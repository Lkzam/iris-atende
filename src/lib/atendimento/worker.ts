import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { responderCliente } from "@/lib/agente/agente";
import { AVISO_AUTOMACAO } from "@/lib/agente/prompt";
import { custoUsd, somarPorModelo } from "@/lib/agente/custos";
import type { ContextoConversa, MensagemHistorico } from "@/lib/agente/tipos";
import { enviarPeloCanal, type Canal } from "./envio";
import { operacoesDaConversa } from "./operacoes";
import { avisarEmpresa } from "./avisos";

let anthropic: Anthropic | null = null;
function clienteAnthropic() {
  anthropic ??= new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  return anthropic;
}

const DESISTIR_APOS_MS = 10 * 60_000; // mensagem pendente há mais que isso vira erro (não responde fora de hora)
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
  | "sem_resposta";

/**
 * Processa as mensagens pendentes de uma conversa: junta as mensagens seguidas, chama o agente e envia.
 * Seguro para chamar várias vezes: a trava no banco garante um processamento por conversa.
 */
export async function processarConversa(
  conversaId: string,
  opcoes: { esperarSilencioMs?: number } = {},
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
          "id, empresa_id, cliente_id, modo, pausada_ate, aviso_automacao_enviado, canais(id, empresa_id, tipo, instancia, status, numero), clientes(nome, telefone), empresas(nome, nicho, fuso, endereco, config_ia(*))",
        )
        .eq("id", conversaId)
        .single();
      if (!conversa) return "sem_pendentes";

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

      if (Date.now() - new Date(pendentes[0].criado_em).getTime() > DESISTIR_APOS_MS) {
        await marcar("erro", "Não foi respondida a tempo.");
        return "sem_resposta";
      }

      const canal = conversa.canais as unknown as Canal;
      const cliente = conversa.clientes as unknown as { nome: string | null; telefone: string };
      const empresa = conversa.empresas as unknown as {
        nome: string;
        nicho: ContextoConversa["nicho"];
        fuso: string;
        endereco: string | null;
        config_ia: Record<string, unknown> | Record<string, unknown>[] | null;
      };
      const cfg = (Array.isArray(empresa.config_ia) ? empresa.config_ia[0] : empresa.config_ia) ?? {};
      const simulacao = canal.tipo === "simulador";

      const pausada = conversa.pausada_ate && new Date(conversa.pausada_ate).getTime() > Date.now();
      if (!simulacao && (!cfg.ia_ativa || conversa.modo === "humano" || pausada)) {
        await marcar("ignorada"); // fica salva para o atendente ver no painel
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
        .select("autor, texto, direcao, status")
        .eq("conversa_id", conversaId)
        .neq("status", "erro")
        .order("criado_em", { ascending: false })
        .limit(40);
      const historico: MensagemHistorico[] = (anteriores ?? []).reverse().map((m) => ({ autor: m.autor, texto: m.texto }));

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
        },
      };

      const resposta = await responderCliente({
        cliente: clienteAnthropic(),
        modelo: env("ANTHROPIC_MODEL"),
        contexto,
        historico,
        operacoes: operacoesDaConversa(contexto, sb),
      });

      if (resposta?.uso.length) {
        // Controle de custo por empresa. Falhar aqui não pode impedir a resposta ao cliente.
        const respostaId = crypto.randomUUID();
        const { error } = await sb.from("uso_ia").insert(
          somarPorModelo(resposta.uso).map((u) => ({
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
          if (aviso) await sb.from("conversas").update({ aviso_automacao_enviado: true }).eq("id", conversaId);
        } catch (erro) {
          await sb
            .from("mensagens")
            .update({ status: "erro", erro: String((erro as Error).message).slice(0, 500) })
            .eq("id", saida!.id);
          // Não relança: a varredura chamaria a IA de novo (custo) e o canal provavelmente continua fora.
          // Fica como erro no painel para a equipe responder.
          await marcar("erro", "A resposta da IA não pôde ser enviada (WhatsApp desconectado?).");
          return "sem_resposta";
        }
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
    await processarConversa(id).catch((e) => console.error("[varredura] conversa", id, e));
  }
  return conversas.length;
}
