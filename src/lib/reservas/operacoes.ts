import "server-only";
import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sha256 } from "@/lib/cripto";
import { criarComChave } from "@/lib/atendimento/chave";
import type { ContextoConversa, Operacoes } from "@/lib/agente/tipos";
import { avisarEmpresa, type TipoAviso } from "@/lib/atendimento/avisos";
import { bloqueioDeAlteracao, faltaNome } from "@/lib/atendimento/regras";
import {
  centavosEmReais,
  dataCurta,
  inicioDaEstadia,
  noitesEntre,
  prazoDoSinal,
  problemaDasDatas,
  valoresDaReserva,
  vagasNoPeriodo,
  type RegrasHospedagem,
} from "./regras";
import { sincronizarReserva } from "./google";
import { fechamentosDaPousada } from "./fechamento";
import { noitesFechadas } from "@/lib/fechamentos";

interface Quarto {
  id: string;
  nome: string;
  descricao: string | null;
  quantidade: number;
  hospedes_max: number;
  diaria_centavos: number;
}

type MetodosReserva = Pick<
  Required<Operacoes>,
  "listarQuartos" | "consultarQuartos" | "reservarQuarto" | "minhasReservas" | "remarcarReserva" | "cancelarReserva"
>;

const SIMULACAO_ID = "00000000-0000-4000-8000-000000000001";

/** Ferramentas de reserva da IA. Empresa e cliente vêm do contexto do servidor, nunca do modelo. */
export function operacoesDeReserva(ctx: ContextoConversa, regras: RegrasHospedagem, sb: SupabaseClient): MetodosReserva {
  const empresa = ctx.empresaId;
  const hoje = () => DateTime.now().setZone(ctx.fuso).toISODate()!;
  const sinalAtivo = regras.sinalPct > 0 && Boolean(ctx.config.pagamentoPixChave.trim());

  async function quartosAtivos(): Promise<Quarto[]> {
    const { data, error } = await sb
      .from("quartos")
      .select("id, nome, descricao, quantidade, hospedes_max, diaria_centavos")
      .eq("empresa_id", empresa)
      .eq("ativo", true)
      .order("diaria_centavos");
    if (error) throw error;
    return data ?? [];
  }

  async function reservasNoPeriodo(entrada: string, saida: string, ignorar?: string) {
    let q = sb
      .from("reservas")
      .select("id, quarto_id, entrada, saida, status")
      .eq("empresa_id", empresa)
      .in("status", ["aguardando_sinal", "confirmada"])
      .lt("entrada", saida)
      .gt("saida", entrada);
    if (ignorar) q = q.neq("id", ignorar);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  }

  /** Erro para a IA se alguma noite cai num período em que a pousada está fechada. */
  async function fechadoNoPeriodo(entrada: string, saida: string): Promise<string | null> {
    const fechados = await fechamentosDaPousada(sb, empresa, entrada, saida, ctx.fuso);
    const noites = noitesFechadas(fechados, entrada, saida, ctx.fuso);
    if (noites.length === 0) return null;
    return `A pousada está fechada na(s) noite(s) ${noites.map(dataCurta).join(", ")} e não aceita reserva nessas datas. Diga isso ao cliente e ofereça outras datas.`;
  }

  function resumoDaEstadia(q: Quarto, entrada: string, saida: string, hospedes: number) {
    const noites = noitesEntre(entrada, saida);
    const { total, sinal } = valoresDaReserva(q.diaria_centavos, noites, sinalAtivo ? regras.sinalPct : 0);
    return {
      quarto: q.nome,
      entrada: `${dataCurta(entrada)} (check-in a partir das ${regras.checkin})`,
      saida: `${dataCurta(saida)} (check-out até ${regras.checkout})`,
      noites,
      hospedes,
      diaria: centavosEmReais(q.diaria_centavos),
      total: centavosEmReais(total),
      ...(sinal ? { sinal: centavosEmReais(sinal) } : {}),
      _total: total,
      _sinal: sinal,
    };
  }

  const semInternos = <T extends Record<string, unknown>>(o: T) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_")));

  function nomeCliente(nome?: string | null) {
    return nome?.trim() || ctx.clienteNome || `cliente +${ctx.clienteTelefone}`;
  }

  async function aposMudanca(reservaId: string, tipo: TipoAviso, texto: string) {
    await sincronizarReserva(reservaId).catch((e) => console.error("[google] reserva", e));
    await avisarEmpresa(empresa, tipo, texto, null, reservaId).catch((e) => console.error("[aviso]", e));
  }

  /** Reserva ativa do próprio cliente. */
  async function minhaReserva(id: string) {
    const { data } = await sb
      .from("reservas")
      .select("id, quarto_id, entrada, saida, hospedes, status, quartos(nome)")
      .eq("empresa_id", empresa)
      .eq("cliente_id", ctx.clienteId)
      .eq("id", id)
      .maybeSingle();
    return data;
  }

  return {
    async listarQuartos() {
      const quartos = await quartosAtivos();
      return {
        ok: true,
        regras: {
          checkin: `a partir das ${regras.checkin}`,
          checkout: `até ${regras.checkout}`,
          minimo_noites: regras.minNoites,
          ...(sinalAtivo ? { sinal: `${regras.sinalPct}% por Pix para garantir a reserva, em até ${regras.sinalPrazoHoras}h` } : {}),
        },
        quartos: quartos.map((q) => ({
          id: q.id,
          nome: q.nome,
          descricao: q.descricao,
          hospedes_max: q.hospedes_max,
          diaria: centavosEmReais(q.diaria_centavos),
        })),
      };
    },

    async consultarQuartos({ entrada, saida, hospedes }) {
      const problema = problemaDasDatas(entrada, saida, regras, hoje()) ?? (await fechadoNoPeriodo(entrada, saida));
      if (problema) return { ok: false, erro: problema };
      const [quartos, reservas] = await Promise.all([quartosAtivos(), reservasNoPeriodo(entrada, saida)]);
      if (quartos.length === 0) return { ok: false, erro: "Nenhum quarto cadastrado. Use chamar_atendente." };
      const cabem = quartos.filter((q) => q.hospedes_max >= hospedes);
      const opcoes = cabem.map((q) => ({
        nome: q.nome,
        vagas: vagasNoPeriodo(q, reservas, entrada, saida),
        dados: { id: q.id, ...semInternos(resumoDaEstadia(q, entrada, saida, hospedes)) },
      }));
      return {
        ok: true,
        com_vaga: opcoes.filter((o) => o.vagas > 0).map((o) => ({ ...o.dados, vagas: o.vagas })),
        lotados: opcoes.filter((o) => o.vagas === 0).map((o) => o.nome),
        ...(cabem.length === 0
          ? { aviso: `Nenhum tipo de quarto comporta ${hospedes} pessoas. Ofereça dividir em mais de um quarto (uma reserva por quarto).` }
          : {}),
      };
    },

    async reservarQuarto({ quarto_id, entrada, saida, hospedes, nome_cliente, forma_pagamento }) {
      if (faltaNome(ctx.config, nome_cliente)) {
        return { ok: false, erro: "Pergunte o nome do cliente e chame reservar_quarto de novo com nome_cliente." };
      }
      const problema = problemaDasDatas(entrada, saida, regras, hoje()) ?? (await fechadoNoPeriodo(entrada, saida));
      if (problema) return { ok: false, erro: problema };
      const quarto = (await quartosAtivos()).find((q) => q.id === quarto_id);
      if (!quarto) return { ok: false, erro: "Tipo de quarto não encontrado. Use listar_quartos." };
      if (hospedes > quarto.hospedes_max) {
        return { ok: false, erro: `Esse quarto comporta até ${quarto.hospedes_max} pessoas. Ofereça outro tipo ou mais de um quarto.` };
      }
      const r = resumoDaEstadia(quarto, entrada, saida, hospedes);
      const agora = new Date();
      const prazo = r._sinal ? prazoDoSinal(agora, regras.sinalPrazoHoras, entrada, regras.checkin, ctx.fuso) : null;
      const pagamento = r._sinal ? "pix" : ctx.config.pagamentoPerguntar ? (forma_pagamento ?? null) : null;
      const resumo = {
        ...semInternos(r),
        ...(prazo ? { pagar_sinal_ate: DateTime.fromJSDate(prazo, { zone: ctx.fuso }).setLocale("pt-BR").toFormat("dd/MM 'às' HH:mm") } : {}),
        situacao: r._sinal ? "pré-reservada: aguardando o sinal" : "confirmada",
      };
      if (ctx.simulacao) return { ok: true, reserva: { id: SIMULACAO_ID, ...resumo } };

      const chave = sha256([ctx.conversaId, quarto.id, entrada, saida, String(hospedes)].join("|"));
      type RespostaReserva = { resultado: string; reserva?: { id: string; status?: string }; motivo?: string; noites?: string[] };
      const res = await criarComChave<RespostaReserva>(chave, (x) => x.reserva, async (p_chave) => {
        const { data, error } = await sb.rpc("criar_reserva", {
          p_empresa: empresa,
          p_quarto: quarto.id,
          p_cliente: ctx.clienteId,
          p_conversa: ctx.conversaId,
          p_entrada: entrada,
          p_saida: saida,
          p_hospedes: hospedes,
          p_chave,
          p_origem: "ia",
          p_status: r._sinal ? "aguardando_sinal" : "confirmada",
          p_valor_centavos: r._total,
          p_sinal_centavos: r._sinal,
          p_sinal_prazo: prazo?.toISOString() ?? null,
          p_forma_pagamento: pagamento,
          p_nome_hospede: nome_cliente?.trim() || null,
        });
        if (error) throw error;
        return data as RespostaReserva;
      });
      if (res.resultado === "lotado") {
        return {
          ok: false,
          erro: `Lotado para ${quarto.nome} na(s) noite(s) ${(res.noites ?? []).map(dataCurta).join(", ")}. Consulte de novo e ofereça outro tipo de quarto ou outras datas.`,
        };
      }
      if (res.resultado === "invalido") return { ok: false, erro: res.motivo ?? "Não foi possível reservar." };

      if (nome_cliente?.trim()) {
        await sb.from("clientes").update({ nome: nome_cliente.trim() }).eq("empresa_id", empresa).eq("id", ctx.clienteId);
      }
      if (res.resultado === "criado") {
        const linhas = [
          r._sinal ? "🏨 *Nova pré-reserva (aguardando sinal)*" : "🏨 *Nova reserva*",
          `${nomeCliente(nome_cliente)} (+${ctx.clienteTelefone})`,
          `${quarto.nome} · ${hospedes} hóspede(s)`,
          `${dataCurta(entrada)} → ${dataCurta(saida)} (${r.noites} noite${r.noites > 1 ? "s" : ""})`,
          `Total: ${r.total}`,
          r._sinal ? `Sinal: ${centavosEmReais(r._sinal)} por Pix até ${resumo.pagar_sinal_ate} (conferir e marcar no painel)` : "",
          !r._sinal && pagamento ? `Pagamento: ${pagamento === "pix" ? "Pix pela conversa (conferir)" : "na chegada"}` : "",
        ];
        await aposMudanca(res.reserva!.id, "reserva_criada", linhas.filter(Boolean).join("\n"));
      }
      return { ok: true, reserva: { id: res.reserva!.id, ...resumo } };
    },

    async minhasReservas() {
      const { data, error } = await sb
        .from("reservas")
        .select("id, quarto_id, entrada, saida, hospedes, status, valor_centavos, sinal_centavos, quartos(nome)")
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId)
        .in("status", ["aguardando_sinal", "confirmada"])
        .gte("saida", hoje())
        .order("entrada")
        .limit(20);
      if (error) throw error;
      return {
        ok: true,
        reservas: (data ?? []).map((x) => ({
          id: x.id,
          quarto_id: x.quarto_id,
          quarto: (x.quartos as unknown as { nome: string }).nome,
          entrada: x.entrada,
          saida: x.saida,
          noites: noitesEntre(x.entrada, x.saida),
          hospedes: x.hospedes,
          total: centavosEmReais(x.valor_centavos),
          situacao: x.status === "aguardando_sinal" ? `aguardando o sinal de ${centavosEmReais(x.sinal_centavos)}` : "confirmada",
        })),
      };
    },

    async remarcarReserva({ reserva_id, entrada, saida, quarto_id, hospedes }) {
      const atual = await minhaReserva(reserva_id);
      if (!atual || !["aguardando_sinal", "confirmada"].includes(atual.status)) {
        return { ok: false, erro: "Reserva não encontrada para este cliente." };
      }
      const bloqueio = bloqueioDeAlteracao(ctx.config, "remarcar", inicioDaEstadia(atual.entrada, regras.checkin, ctx.fuso));
      if (bloqueio) return { ok: false, erro: bloqueio };
      const problema = problemaDasDatas(entrada, saida, regras, hoje()) ?? (await fechadoNoPeriodo(entrada, saida));
      if (problema) return { ok: false, erro: problema };
      const quarto = (await quartosAtivos()).find((q) => q.id === (quarto_id ?? atual.quarto_id));
      if (!quarto) return { ok: false, erro: "Tipo de quarto não encontrado. Use listar_quartos." };
      const pessoas = hospedes ?? atual.hospedes;
      const r = resumoDaEstadia(quarto, entrada, saida, pessoas);
      const antes = `${dataCurta(atual.entrada)} → ${dataCurta(atual.saida)}`;
      if (ctx.simulacao) return { ok: true, reserva: { id: atual.id, ...semInternos(r), antes } };

      const { data, error } = await sb.rpc("remarcar_reserva", {
        p_empresa: empresa,
        p_reserva: atual.id,
        p_cliente: ctx.clienteId,
        p_entrada: entrada,
        p_saida: saida,
        p_quarto: quarto.id,
        p_hospedes: pessoas,
        p_valor_centavos: r._total,
      });
      if (error) throw error;
      const res = data as { resultado: string; motivo?: string; noites?: string[] };
      if (res.resultado === "lotado") {
        return { ok: false, erro: `Lotado na(s) noite(s) ${(res.noites ?? []).map(dataCurta).join(", ")}. Ofereça outras datas ou outro quarto.` };
      }
      if (res.resultado !== "remarcado") return { ok: false, erro: res.motivo ?? "Não foi possível remarcar." };
      await aposMudanca(
        atual.id,
        "reserva_remarcada",
        `🔁 *Reserva alterada*\n${nomeCliente()} (+${ctx.clienteTelefone})\n${quarto.nome} · ${pessoas} hóspede(s)\nDe: ${antes}\nPara: ${dataCurta(entrada)} → ${dataCurta(saida)}\nNovo total: ${r.total}`,
      );
      return { ok: true, reserva: { id: atual.id, ...semInternos(r), antes } };
    },

    async cancelarReserva({ reserva_id }) {
      const atual = await minhaReserva(reserva_id);
      if (!atual) return { ok: false, erro: "Reserva não encontrada para este cliente." };
      if (["aguardando_sinal", "confirmada"].includes(atual.status)) {
        const bloqueio = bloqueioDeAlteracao(ctx.config, "cancelar", inicioDaEstadia(atual.entrada, regras.checkin, ctx.fuso));
        if (bloqueio) return { ok: false, erro: bloqueio };
      }
      const quarto = (atual.quartos as unknown as { nome: string } | null)?.nome ?? "quarto";
      const periodo = `${dataCurta(atual.entrada)} → ${dataCurta(atual.saida)}`;
      if (ctx.simulacao) return { ok: true, cancelada: { quarto, periodo } };
      const { data, error } = await sb.rpc("cancelar_reserva", {
        p_empresa: empresa,
        p_reserva: reserva_id,
        p_cliente: ctx.clienteId,
        p_motivo: "cancelada pelo cliente",
      });
      if (error) throw error;
      const res = data as { resultado: string };
      if (res.resultado === "nao_encontrado") return { ok: false, erro: "Reserva não encontrada para este cliente." };
      if (res.resultado === "ja_cancelado") return { ok: true, ja_estava_cancelada: true };
      await aposMudanca(
        reserva_id,
        "reserva_cancelada",
        `❌ *Reserva cancelada pelo cliente*\n${nomeCliente()} (+${ctx.clienteTelefone})\n${quarto}\n${periodo}`,
      );
      return { ok: true, cancelada: { quarto, periodo } };
    },
  };
}
