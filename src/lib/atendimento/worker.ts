import "server-only";
import { ehPlano, temModulo } from "@/lib/acesso";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { responderCliente } from "@/lib/agente/agente";
import { AVISO_AUTOMACAO } from "@/lib/agente/prompt";
import { custoUsd, somarPorModelo } from "@/lib/agente/custos";
import type { ContextoConversa, MensagemHistorico } from "@/lib/agente/tipos";
import { classificarMensagem, geraAlerta, VERSAO_CLASSIFICADOR, type ResultadoClassificador } from "@/lib/agente/classificador";
import { enviarPeloCanal, type Canal } from "./envio";
import {
  atrasoEmMinutos,
  ehFalhaDaIa,
  ESPERA_MAXIMA_MS,
  FALHAS_PARA_ALERTAR,
  proximaTentativa,
  resumoDoErro,
} from "./resiliencia";
import { operacoesDaConversa } from "./operacoes";
import { avisarEmpresa } from "./avisos";
import { iaLiberadaParaEmpresa, marcarAvisoDeTeto, tetoDaEmpresa } from "@/lib/assinatura/servidor";
import { mesDeBrasilia } from "@/lib/assinatura/teto";
import { regrasDeHospedagem } from "@/lib/reservas/config";
import { regrasDeMesa } from "@/lib/mesas/config";

let anthropic: Anthropic | null = null;
function clienteAnthropic() {
  anthropic ??= new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  return anthropic;
}

/** Anti-abuso/custo: respostas da IA por conversa na última hora. Passou disso, a conversa vai para a equipe. */
export const LIMITE_RESPOSTAS_POR_HORA = 30;
/**
 * Anti-abuso/custo do "Testar a IA": respostas por EMPRESA na última hora. O cadastro é aberto e "Recomeçar"
 * cria outra conversa, então o limite por conversa não basta: conta pelo uso_ia, que não é apagado.
 */
export const LIMITE_SIMULADOR_POR_HORA = 40;

export async function simuladorNoLimite(empresaId: string, sb = supabaseAdmin()): Promise<boolean> {
  const { count, error } = await sb
    .from("uso_ia")
    .select("id", { count: "exact", head: true })
    .eq("empresa_id", empresaId)
    .eq("simulacao", true)
    .gte("criado_em", new Date(Date.now() - 3_600_000).toISOString());
  if (error) throw error; // na dúvida, não chama a IA
  return (count ?? 0) >= LIMITE_SIMULADOR_POR_HORA;
}

export type ResultadoProcessamento =
  | "respondido"
  | "sem_pendentes"
  | "aguardando_cliente"
  | "ocupado"
  | "pausado"
  | "sem_resposta"
  | "ia_indisponivel"; // a IA não respondeu: as mensagens continuam pendentes e a varredura tenta de novo

/**
 * Processa as mensagens pendentes de uma conversa: junta as mensagens seguidas, chama o agente e envia.
 * Seguro para chamar várias vezes: a trava no banco garante um processamento por conversa.
 */
export async function processarConversa(
  conversaId: string,
  opcoes: { esperarSilencioMs?: number; respeitarEsperaDaIa?: boolean } = {},
): Promise<ResultadoProcessamento> {
  const sb = supabaseAdmin();
  const { data: travou } = await sb.rpc("reivindicar_conversa", { p_conversa: conversaId, p_segundos: 180 });
  if (!travou) return "ocupado";

  try {
    let resultado: ResultadoProcessamento = "sem_pendentes";
    for (let rodada = 0; rodada < 3; rodada++) {
      const { data: conversa } = await sb
        .from("conversas")
        .select(
          "id, empresa_id, cliente_id, modo, pausada_ate, aviso_automacao_enviado, ia_falhas, ia_proxima_tentativa, canais(id, empresa_id, tipo, instancia, status, numero), clientes(nome, telefone), empresas(nome, nicho, fuso, endereco, plano, config_ia(*))",
        )
        .eq("id", conversaId)
        .single();
      if (!conversa) return "sem_pendentes";
      // A IA falhou há pouco nesta conversa: a varredura espera o tempo combinado antes de tentar de novo.
      if (opcoes.respeitarEsperaDaIa && conversa.ia_proxima_tentativa && new Date(conversa.ia_proxima_tentativa).getTime() > Date.now()) {
        return "ia_indisponivel";
      }

      const { data: pendentes } = await sb
        .from("mensagens")
        .select("id, criado_em")
        .eq("conversa_id", conversaId)
        .eq("direcao", "entrada")
        .eq("status", "pendente")
        .order("criado_em");
      if (!pendentes?.length) return resultado;

      const ultima = new Date(pendentes[pendentes.length - 1].criado_em).getTime();
      if (opcoes.esperarSilencioMs && Date.now() - ultima < opcoes.esperarSilencioMs) return "aguardando_cliente";

      const ids = pendentes.map((p) => p.id);
      const marcar = (status: string, erro?: string) =>
        sb.from("mensagens").update({ status, erro: erro ?? null }).in("id", ids);

      const primeiraPendente = new Date(pendentes[0].criado_em);
      if (Date.now() - primeiraPendente.getTime() > ESPERA_MAXIMA_MS) {
        await marcar("erro", "Ficou sem resposta por mais de 24 h (IA fora do ar). Responda pelo painel.");
        return "sem_resposta";
      }

      const canal = conversa.canais as unknown as Canal;
      const cliente = conversa.clientes as unknown as { nome: string | null; telefone: string };
      const empresa = conversa.empresas as unknown as {
        nome: string;
        nicho: ContextoConversa["nicho"];
        fuso: string;
        endereco: string | null;
        plano: string | null;
        config_ia: Record<string, unknown> | Record<string, unknown>[] | null;
      };
      // Reservas (quartos e mesas) só entram para a IA se o plano tem o módulo de reservas.
      const planoComReservas = temModulo(ehPlano(empresa.plano) ? empresa.plano : null, "reservas");
      const cfg = (Array.isArray(empresa.config_ia) ? empresa.config_ia[0] : empresa.config_ia) ?? {};
      const simulacao = canal.tipo === "simulador";

      const pausada = conversa.pausada_ate && new Date(conversa.pausada_ate).getTime() > Date.now();
      if (!simulacao && (!cfg.ia_ativa || conversa.modo === "humano" || pausada)) {
        await marcar("ignorada"); // fica salva para o atendente ver no painel
        return "pausado";
      }
      // Assinatura bloqueada (venceu e passou da tolerância, ou bloqueio manual): a IA não atende.
      if (!simulacao && !(await iaLiberadaParaEmpresa(conversa.empresa_id))) {
        await marcar("ignorada", "Assinatura vencida: a IA está pausada até o pagamento.");
        return "pausado";
      }
      // Teto de gasto de IA do mês (conta o simulador também). Avisa a empresa uma vez por mês.
      const teto = await tetoDaEmpresa(conversa.empresa_id);
      if (teto?.estourado) {
        await marcar("ignorada", "Limite de uso da IA do mês atingido: a IA volta no dia 1.");
        if (simulacao) return "pausado";
        const mes = mesDeBrasilia(new Date());
        if (await marcarAvisoDeTeto(conversa.empresa_id, mes)) {
          await avisarEmpresa(
            conversa.empresa_id,
            "atendente_solicitado",
            `⚠️ *Limite de uso da IA atingido*
A IA atingiu o limite de uso do mês e parou de responder no WhatsApp até o dia 1. As mensagens continuam chegando no painel para a equipe responder. Para aumentar o limite, fale com o suporte.`,
            null,
          ).catch((e) => console.error("[aviso]", e));
        }
        return "pausado";
      }

      if (!simulacao) {
        const { count } = await sb
          .from("mensagens")
          .select("id", { count: "exact", head: true })
          .eq("conversa_id", conversaId)
          .eq("autor", "ia")
          .gte("criado_em", new Date(Date.now() - 3_600_000).toISOString());
        if ((count ?? 0) >= LIMITE_RESPOSTAS_POR_HORA) {
          await marcar("ignorada");
          await sb.from("conversas").update({ modo: "humano" }).eq("id", conversaId);
          await avisarEmpresa(
            conversa.empresa_id,
            "atendente_solicitado",
            `⚠️ *Conversa com muitas mensagens*
+${(conversa.clientes as unknown as { telefone: string }).telefone}
A IA respondeu ${LIMITE_RESPOSTAS_POR_HORA} vezes em 1 hora e foi pausada nesta conversa. Veja no painel.`,
            null,
          ).catch((e) => console.error("[aviso]", e));
          return "pausado";
        }
      }

      const { data: anteriores } = await sb
        .from("mensagens")
        .select("id, autor, texto, direcao, status")
        .eq("conversa_id", conversaId)
        .neq("status", "erro")
        .order("criado_em", { ascending: false })
        .limit(40);
      const historico: MensagemHistorico[] = (anteriores ?? []).reverse().map((m) => ({ autor: m.autor, texto: m.texto }));

      // Reservas por diária: só se a empresa tem quartos ativos cadastrados.
      const { count: quartosAtivos } = await sb
        .from("quartos")
        .select("id", { count: "exact", head: true })
        .eq("empresa_id", conversa.empresa_id)
        .eq("ativo", true);
      const hospedagem = planoComReservas && (quartosAtivos ?? 0) > 0 ? regrasDeHospedagem(cfg) : null;
      // Reserva de mesa: só se a empresa tem mesas ativas cadastradas.
      const { count: mesasAtivas } = await sb
        .from("mesas")
        .select("id", { count: "exact", head: true })
        .eq("empresa_id", conversa.empresa_id)
        .eq("ativo", true);
      const mesas = planoComReservas && (mesasAtivas ?? 0) > 0 ? regrasDeMesa(cfg) : null;

      const contexto: ContextoConversa = {
        empresaId: conversa.empresa_id,
        empresaNome: empresa.nome,
        nicho: empresa.nicho,
        fuso: empresa.fuso,
        endereco: empresa.endereco,
        conversaId,
        clienteId: conversa.cliente_id,
        clienteNome: cliente.nome,
        clienteTelefone: cliente.telefone,
        simulacao,
        atrasoMinutos: atrasoEmMinutos(primeiraPendente, new Date()),
        hospedagem,
        mesas,
        config: {
          nomeAssistente: String(cfg.nome_assistente ?? "Iris"),
          tom: String(cfg.tom ?? ""),
          boasVindas: String(cfg.boas_vindas ?? ""),
          faq: String(cfg.faq ?? ""),
          regras: String(cfg.regras ?? ""),
          antecedenciaMinHoras: Number(cfg.antecedencia_min_horas ?? 2),
          janelaDias: Number(cfg.janela_dias ?? 30),
          intervaloSlotsMin: Number(cfg.intervalo_slots_min ?? 30),
          iaAtiva: Boolean(cfg.ia_ativa),
          iaPodeRemarcar: cfg.ia_pode_remarcar !== false,
          iaPodeCancelar: cfg.ia_pode_cancelar !== false,
          antecedenciaAlteracaoHoras: Number(cfg.antecedencia_alteracao_horas ?? 0),
          pedirNome: cfg.pedir_nome !== false,
          pagamentoPerguntar: cfg.pagamento_perguntar === true,
          pagamentoPixChave: String(cfg.pagamento_pix_chave ?? ""),
          pagamentoPixTitular: String(cfg.pagamento_pix_titular ?? ""),
          pagamentoInstrucoes: String(cfg.pagamento_instrucoes ?? ""),
        },
      };

      // Classifica (JSON estruturado) em paralelo com a resposta. Falha na classificação nunca impede a resposta.
      const idsPendentes = new Set(ids);
      const textosNovos = (anteriores ?? []).filter((m) => idsPendentes.has(m.id)).map((m) => m.texto);
      const ultimaResposta = [...historico].reverse().find((m) => m.autor === "ia" || m.autor === "humano")?.texto ?? null;
      const classificando = classificarMensagem({
        cliente: clienteAnthropic(),
        modelo: env("ANTHROPIC_MODEL"),
        mensagens: textosNovos,
        ultimaResposta,
      });
      classificando.catch(() => {}); // o erro é tratado abaixo; evita "unhandled rejection" se a resposta falhar antes

      let resposta: Awaited<ReturnType<typeof responderCliente>>;
      try {
        resposta = await responderCliente({
          cliente: clienteAnthropic(),
          modelo: env("ANTHROPIC_MODEL"),
          contexto,
          historico,
          operacoes: operacoesDaConversa(contexto, sb),
        });
      } catch (erro) {
        // Qualquer falha da IA: NÃO perde a mensagem. Fica pendente e a conversa guarda quando tentar de novo.
        // Fora do ar (rede, 529, 429...) alerta na 2ª falha; erro nosso (ex.: 400 por esquema inválido) alerta já,
        // e as mensagens são respondidas sozinhas assim que a correção entra no ar.
        await registrarFalhaDaIa(conversa, erro, simulacao, pendentes.length);
        return "ia_indisponivel";
      }
      if (conversa.ia_falhas > 0) await iaVoltou(conversaId);

      const classificado = await classificando.catch((e) => {
        console.error("[classificacao]", resumoDoErro(e));
        return null;
      });
      if (classificado) await gravarClassificacao(conversa.empresa_id, conversaId, classificado, simulacao);

      const usoTotal = [...(resposta?.uso ?? []), ...(classificado ? [classificado.uso] : [])];
      if (usoTotal.length) {
        // Controle de custo por empresa (resposta + classificação). Falhar aqui não pode impedir a resposta ao cliente.
        const respostaId = crypto.randomUUID();
        const { error } = await sb.from("uso_ia").insert(
          somarPorModelo(usoTotal).map((u) => ({
            empresa_id: conversa.empresa_id,
            conversa_id: conversaId,
            resposta_id: respostaId,
            simulacao,
            modelo: u.modelo,
            tokens_entrada: u.entrada,
            tokens_saida: u.saida,
            tokens_cache_escrita: u.cacheEscrita,
            tokens_cache_leitura: u.cacheLeitura,
            custo_usd: custoUsd(u),
          })),
        );
        if (error) console.error("[uso_ia]", error.message);
      }

      if (resposta) {
        const aviso = !conversa.aviso_automacao_enviado && !simulacao;
        const texto = aviso ? `${resposta.texto}\n\n_${AVISO_AUTOMACAO}_` : resposta.texto;
        // Grava antes de enviar: o eco que volta pelo webhook é reconhecido pelo texto.
        const { data: saida } = await sb
          .from("mensagens")
          .insert({
            empresa_id: conversa.empresa_id,
            conversa_id: conversaId,
            canal_id: canal.id,
            direcao: "saida",
            autor: "ia",
            texto,
            status: "pendente",
          })
          .select("id")
          .single();
        try {
          const { waMessageId } = await enviarPeloCanal(canal, cliente.telefone, texto);
          await sb.from("mensagens").update({ status: "enviada", wa_message_id: waMessageId }).eq("id", saida!.id);
        } catch (erro) {
          // WhatsApp caiu ou está reconectando: a resposta já está pronta, então NÃO chama a IA de novo.
          // Fica "pendente" na fila de reenvio (reenvio.ts), que tenta de novo com espera crescente.
          const agora = new Date();
          await sb
            .from("mensagens")
            .update({
              erro: String((erro as Error).message).slice(0, 500),
              envio_tentativas: 1,
              ultimo_envio_em: agora.toISOString(),
              proximo_envio_em: proximaTentativa(1, agora).toISOString(),
            })
            .eq("id", saida!.id);
        }
        // O aviso vai junto do texto: enviado agora ou pela fila, não precisa repetir na próxima resposta.
        if (aviso) await sb.from("conversas").update({ aviso_automacao_enviado: true }).eq("id", conversaId);
        resultado = "respondido";
      }
      await marcar("processada");
      // Volta ao topo: se o cliente mandou mais algo enquanto a IA pensava, responde também.
    }
    return resultado;
  } finally {
    await sb.rpc("liberar_conversa", { p_conversa: conversaId });
  }
}

/** Guarda a classificação. Vira alerta no painel se precisa de pessoa ou é prioridade alta (nunca no simulador). */
async function gravarClassificacao(empresaId: string, conversaId: string, r: ResultadoClassificador, simulacao: boolean) {
  const { error } = await supabaseAdmin()
    .from("classificacoes")
    .insert({
      empresa_id: empresaId,
      conversa_id: conversaId,
      ...r.classificacao,
      alerta: !simulacao && geraAlerta(r.classificacao),
      simulacao,
      modelo: r.uso.modelo,
      versao_prompt: VERSAO_CLASSIFICADOR,
    });
  if (error) console.error("[classificacao] gravar", error.message);
}

async function registrarFalhaDaIa(
  conversa: { id: string; empresa_id: string; ia_falhas: number },
  erro: unknown,
  simulacao: boolean,
  pendentes: number,
) {
  const sb = supabaseAdmin();
  const falhas = conversa.ia_falhas + 1;
  const motivo = resumoDoErro(erro);
  const foraDoAr = ehFalhaDaIa(erro);
  console.error(`[worker] ${foraDoAr ? "IA indisponível" : "Erro ao chamar a IA"} (falha ${falhas}) na conversa ${conversa.id}:`, motivo);
  await sb
    .from("conversas")
    .update({ ia_falhas: falhas, ia_proxima_tentativa: proximaTentativa(falhas, new Date()).toISOString(), ia_ultimo_erro: motivo })
    .eq("id", conversa.id);
  if (simulacao || falhas < (foraDoAr ? FALHAS_PARA_ALERTAR : 1)) return;
  const { count } = await sb
    .from("classificacoes")
    .select("id", { count: "exact", head: true })
    .eq("conversa_id", conversa.id)
    .eq("categoria", "sistema")
    .is("resolvido_em", null);
  if (!count) {
    await sb.from("classificacoes").insert({
      empresa_id: conversa.empresa_id,
      conversa_id: conversa.id,
      categoria: "sistema",
      prioridade: "alta",
      assunto: `${foraDoAr ? "IA fora do ar" : "Erro ao chamar a IA"}: ${pendentes} mensage${pendentes > 1 ? "ns aguardando" : "m aguardando"} resposta`,
      precisa_humano: true,
      alerta: true,
      modelo: "sistema",
      versao_prompt: "-",
    });
  }
}

/** A IA respondeu de novo: zera o contador e fecha o alerta de "IA fora do ar" desta conversa. */
async function iaVoltou(conversaId: string) {
  const sb = supabaseAdmin();
  await sb.from("conversas").update({ ia_falhas: 0, ia_proxima_tentativa: null, ia_ultimo_erro: null }).eq("id", conversaId);
  await sb
    .from("classificacoes")
    .update({ resolvido_em: new Date().toISOString() })
    .eq("conversa_id", conversaId)
    .eq("categoria", "sistema")
    .is("resolvido_em", null);
}

/** Conversas com mensagens esquecidas na fila (função caiu, deploy no meio etc.). */
export async function processarPendentesAtrasadas(limite = 10) {
  const { data } = await supabaseAdmin()
    .from("mensagens")
    .select("conversa_id")
    .eq("direcao", "entrada")
    .eq("status", "pendente")
    .lt("criado_em", new Date(Date.now() - 30_000).toISOString())
    .order("criado_em")
    .limit(100);
  const conversas = [...new Set((data ?? []).map((m) => m.conversa_id))].slice(0, limite);
  for (const id of conversas) {
    await processarConversa(id, { respeitarEsperaDaIa: true }).catch((e) => console.error("[varredura] conversa", id, e));
  }
  return conversas.length;
}
