import "server-only";
import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { contaGoogleDaEmpresa } from "@/lib/google/conta";
import { ocupadosManuais } from "@/lib/google/calendario";
import { sha256 } from "@/lib/cripto";
import { criarComChave } from "./chave";
import { areasQueFecham } from "@/lib/fechamentos";
import {
  dataLocalIso,
  diasAPartirDe,
  formatarDataHora,
  formatarHorario,
  horariosLivresNoDia,
  janelaDosDias,
  localParaData,
  type Expediente,
  type Ocupado,
} from "@/lib/agenda/disponibilidade";
import type { ContextoConversa, Operacoes, ResultadoFerramenta } from "@/lib/agente/tipos";
import { formatarPreco, lerPeriodo, periodoTexto } from "./formatos";
import { avisarEmpresa } from "./avisos";
import { sincronizarAgendamento } from "./sincronizacao";
import { bloqueioDeAlteracao as regraDeAlteracao, faltaNome, problemaPagamento } from "./regras";
import { operacoesDeReserva } from "@/lib/reservas/operacoes";
import { operacoesDeMesa } from "@/lib/mesas/operacoes";

interface ProfissionalDoServico {
  id: string;
  nome: string;
  google_calendar_id: string | null;
  duracao_min: number;
}

interface Servico {
  id: string;
  nome: string;
  duracao_min: number;
  tipo_preco: string;
  preco_centavos: number | null;
  vagas_por_horario: number | null; // null = um cliente por vez com cada profissional
}

const MAX_HORARIOS_POR_DIA = 8;
// No simulador nada é gravado, mas a resposta da ferramenta tem o mesmo formato da real.
const SIMULACAO_ID = "00000000-0000-4000-8000-000000000000";

/** Implementação real das ferramentas do agente. Tudo amarrado à empresa/cliente do contexto. */
export function operacoesDaConversa(ctx: ContextoConversa, sb: SupabaseClient = supabaseAdmin()): Operacoes {
  const empresa = ctx.empresaId;

  async function carregarServico(servicoId: string): Promise<Servico | null> {
    const { data } = await sb
      .from("servicos")
      .select("id, nome, duracao_min, tipo_preco, preco_centavos, vagas_por_horario")
      .eq("empresa_id", empresa)
      .eq("id", servicoId)
      .eq("ativo", true)
      .maybeSingle();
    return data;
  }

  async function profissionaisDoServico(servico: Servico, profissionalId?: string | null): Promise<ProfissionalDoServico[]> {
    let q = sb
      .from("profissional_servicos")
      .select("duracao_min, profissionais!inner(id, nome, google_calendar_id, ativo)")
      .eq("empresa_id", empresa)
      .eq("servico_id", servico.id)
      .eq("profissionais.ativo", true);
    if (profissionalId) q = q.eq("profissional_id", profissionalId);
    const { data } = await q;
    return (data ?? []).map((linha) => {
      const p = linha.profissionais as unknown as { id: string; nome: string; google_calendar_id: string | null };
      return { id: p.id, nome: p.nome, google_calendar_id: p.google_calendar_id, duracao_min: linha.duracao_min ?? servico.duracao_min };
    });
  }

  /** Horários livres por profissional e por dia. ignorarAgendamento: o próprio agendamento numa remarcação. */
  async function horariosLivres(
    servico: Servico,
    profissionais: ProfissionalDoServico[],
    datas: string[],
    ignorarAgendamento?: string,
  ): Promise<Map<string, Map<string, Date[]>>> {
    const { inicio, fim } = janelaDosDias(datas, ctx.fuso);
    const ids = profissionais.map((p) => p.id);
    const faixa = periodoTexto(inicio, fim);

    const [expedientes, agendamentos, bloqueios, mesmoServico] = await Promise.all([
      sb.from("horarios_trabalho").select("profissional_id, dia_semana, inicio, fim").eq("empresa_id", empresa).in("profissional_id", ids),
      sb
        .from("agendamentos")
        .select("id, profissional_id, servico_id, periodo")
        .eq("empresa_id", empresa)
        .eq("status", "confirmado")
        .in("profissional_id", ids)
        .overlaps("periodo", faixa),
      sb
        .from("bloqueios")
        .select("profissional_id, periodo")
        .eq("empresa_id", empresa)
        .in("area", areasQueFecham("agenda"))
        .overlaps("periodo", faixa),
      // Serviço com vagas: o limite soma todos os profissionais, inclusive os que não estão nesta consulta.
      servico.vagas_por_horario
        ? sb
            .from("agendamentos")
            .select("id, periodo")
            .eq("empresa_id", empresa)
            .eq("status", "confirmado")
            .eq("servico_id", servico.id)
            .overlaps("periodo", faixa)
        : { data: [], error: null },
    ]);
    for (const r of [expedientes, agendamentos, bloqueios, mesmoServico]) if (r.error) throw r.error;

    // Eventos marcados à mão no Google (se a empresa conectou a agenda).
    const ocupadosGoogle = new Map<string, Ocupado[]>();
    try {
      const conta = await contaGoogleDaEmpresa(empresa);
      if (conta) {
        const calendarios = [...new Set(profissionais.map((p) => p.google_calendar_id || conta.calendarioPadrao))];
        await Promise.all(
          calendarios.map(async (cal) => ocupadosGoogle.set(cal, await ocupadosManuais(conta.accessToken, cal, inicio, fim, ctx.fuso))),
        );
        for (const p of profissionais) {
          const cal = p.google_calendar_id || conta.calendarioPadrao;
          ocupadosGoogle.set(p.id, ocupadosGoogle.get(cal) ?? []);
        }
      }
    } catch (erro) {
      console.error("[agenda] Google indisponível; usando só o banco", erro);
    }

    const vagas = servico.vagas_por_horario
      ? {
          limite: servico.vagas_por_horario,
          marcados: (mesmoServico.data ?? []).filter((a) => a.id !== ignorarAgendamento).map((a) => lerPeriodo(a.periodo)),
        }
      : undefined;

    const agora = new Date();
    const resultado = new Map<string, Map<string, Date[]>>();
    for (const p of profissionais) {
      const expediente: Expediente[] = (expedientes.data ?? [])
        .filter((e) => e.profissional_id === p.id)
        .map((e) => ({ diaSemana: e.dia_semana, inicio: e.inicio, fim: e.fim }));
      const ocupados: Ocupado[] = [
        ...(agendamentos.data ?? [])
          .filter((a) => a.profissional_id === p.id && a.id !== ignorarAgendamento)
          .filter((a) => !vagas || a.servico_id !== servico.id) // o mesmo serviço conta nas vagas
          .map((a) => lerPeriodo(a.periodo)),
        ...(bloqueios.data ?? [])
          .filter((b) => !b.profissional_id || b.profissional_id === p.id)
          .map((b) => lerPeriodo(b.periodo)),
        ...(ocupadosGoogle.get(p.id) ?? []),
      ];
      const porDia = new Map<string, Date[]>();
      for (const data of datas) {
        porDia.set(
          data,
          horariosLivresNoDia({
            fuso: ctx.fuso,
            data,
            duracaoMin: p.duracao_min,
            intervaloMin: ctx.config.intervaloSlotsMin,
            expediente,
            ocupados,
            vagas,
            agora,
            antecedenciaMinHoras: ctx.config.antecedenciaMinHoras,
          }),
        );
      }
      resultado.set(p.id, porDia);
    }
    return resultado;
  }

  function dentroDaJanela(data: Date): boolean {
    const limite = DateTime.now().setZone(ctx.fuso).plus({ days: ctx.config.janelaDias }).endOf("day");
    return DateTime.fromJSDate(data) <= limite;
  }

  async function estaLivre(servico: Servico, p: ProfissionalDoServico, inicio: Date, ignorarAgendamento?: string): Promise<boolean> {
    const data = DateTime.fromJSDate(inicio, { zone: ctx.fuso }).toISODate()!;
    const livres = (await horariosLivres(servico, [p], [data], ignorarAgendamento)).get(p.id)?.get(data) ?? [];
    return livres.some((d) => d.getTime() === inicio.getTime());
  }

  async function nomeServicoEProf(servicoId: string, profissionalId: string) {
    const [s, p] = await Promise.all([
      sb.from("servicos").select("nome").eq("empresa_id", empresa).eq("id", servicoId).single(),
      sb.from("profissionais").select("nome").eq("empresa_id", empresa).eq("id", profissionalId).single(),
    ]);
    return { servico: s.data?.nome ?? "serviço", profissional: p.data?.nome ?? "profissional" };
  }

  const bloqueioDeAlteracao = (acao: "remarcar" | "cancelar", inicio: Date) => regraDeAlteracao(ctx.config, acao, inicio);

  function nomeCliente(nome?: string | null) {
    return nome?.trim() || ctx.clienteNome || `cliente +${ctx.clienteTelefone}`;
  }

  async function aposMudanca(agendamentoId: string, tipo: "agendamento_criado" | "agendamento_remarcado" | "agendamento_cancelado", texto: string) {
    // Google e aviso não podem derrubar a resposta ao cliente: falhas ficam registradas e a varredura refaz.
    await sincronizarAgendamento(agendamentoId).catch((e) => console.error("[google] sync", e));
    await avisarEmpresa(empresa, tipo, texto, agendamentoId).catch((e) => console.error("[aviso]", e));
  }

  /** Hóspede confirmou que vem (respondeu o lembrete da reserva). */
  async function confirmarReserva(reservaId: string): Promise<ResultadoFerramenta> {
    const { data: r } = await sb
      .from("reservas")
      .select("id, entrada, status")
      .eq("empresa_id", empresa)
      .eq("cliente_id", ctx.clienteId)
      .eq("id", reservaId)
      .maybeSingle();
    if (!r || r.status !== "confirmada") return { ok: false, erro: "Reserva confirmada não encontrada para este cliente." };
    if (!ctx.simulacao) {
      const { error } = await sb
        .from("reservas")
        .update({ cliente_confirmou_em: new Date().toISOString() })
        .eq("empresa_id", empresa)
        .eq("id", reservaId);
      if (error) throw error;
    }
    return { ok: true, presenca_confirmada: { entrada: r.entrada } };
  }

  const reservas = ctx.hospedagem ? operacoesDeReserva(ctx, ctx.hospedagem, sb) : {};
  const opsMesa = ctx.mesas ? operacoesDeMesa(ctx, ctx.mesas, sb) : null;
  const { confirmarReservaMesa, ...mesas } = opsMesa ?? { confirmarReservaMesa: null };

  return {
    ...reservas,
    ...mesas,
    async listarServicos() {
      const { data, error } = await sb
        .from("servicos")
        .select("id, nome, descricao, duracao_min, tipo_preco, preco_centavos, profissional_servicos(profissionais(id, nome, ativo))")
        .eq("empresa_id", empresa)
        .eq("ativo", true)
        .order("nome");
      if (error) throw error;
      return {
        ok: true,
        servicos: (data ?? []).map((s) => ({
          id: s.id,
          nome: s.nome,
          descricao: s.descricao,
          duracao_min: s.duracao_min,
          preco: formatarPreco(s.tipo_preco, s.preco_centavos),
          profissionais: (s.profissional_servicos as unknown as { profissionais: { id: string; nome: string; ativo: boolean } }[])
            .map((ps) => ps.profissionais)
            .filter((p) => p?.ativo)
            .map((p) => ({ id: p.id, nome: p.nome })),
        })),
      };
    },

    async consultarDisponibilidade({ servico_id, profissional_id, data, dias, a_partir_das }) {
      const servico = await carregarServico(servico_id);
      if (!servico) return { ok: false, erro: "Serviço não encontrado. Use listar_servicos." };
      const profissionais = await profissionaisDoServico(servico, profissional_id);
      if (profissionais.length === 0) return { ok: false, erro: "Nenhum profissional ativo faz esse serviço." };

      const hoje = DateTime.now().setZone(ctx.fuso).toISODate()!;
      const primeiro = data < hoje ? hoje : data;
      const datas = diasAPartirDe(primeiro, Math.min(dias ?? 1, 7), ctx.fuso).filter((d) =>
        dentroDaJanela(DateTime.fromISO(d, { zone: ctx.fuso }).toJSDate()),
      );
      if (datas.length === 0) return { ok: false, erro: `Só agendamos até ${ctx.config.janelaDias} dias à frente.` };

      const livres = await horariosLivres(servico, profissionais, datas);
      return {
        ok: true,
        servico: { id: servico.id, nome: servico.nome, preco: formatarPreco(servico.tipo_preco, servico.preco_centavos) },
        dias: datas.map((d) => ({
          data: d,
          dia_semana: DateTime.fromISO(d, { zone: ctx.fuso }).setLocale("pt-BR").toFormat("cccc"),
          profissionais: profissionais.map((p) => {
            const todos = livres.get(p.id)?.get(d) ?? [];
            // "HH:MM" compara certo como texto; sem filtro, mostra o dia todo (limitado abaixo).
            const lista = a_partir_das ? todos.filter((h) => formatarHorario(h, ctx.fuso) >= a_partir_das) : todos;
            return {
              id: p.id,
              nome: p.nome,
              duracao_min: p.duracao_min,
              horarios: lista.slice(0, MAX_HORARIOS_POR_DIA).map((h) => formatarHorario(h, ctx.fuso)),
              mais_horarios: Math.max(0, lista.length - MAX_HORARIOS_POR_DIA),
            };
          }),
        })),
      };
    },

    async agendar({ servico_id, profissional_id, inicio, nome_cliente, forma_pagamento }) {
      if (faltaNome(ctx.config, nome_cliente)) {
        return { ok: false, erro: "Pergunte o nome do cliente e chame agendar de novo com nome_cliente." };
      }
      const erroPagamento = problemaPagamento(ctx.config, forma_pagamento);
      if (erroPagamento) return { ok: false, erro: erroPagamento };
      const pagamento = ctx.config.pagamentoPerguntar ? (forma_pagamento ?? null) : null;
      const servico = await carregarServico(servico_id);
      if (!servico) return { ok: false, erro: "Serviço não encontrado." };
      const quando = localParaData(inicio, ctx.fuso);
      if (!quando) return { ok: false, erro: "Data/hora inválida." };
      if (!dentroDaJanela(quando)) return { ok: false, erro: `Só agendamos até ${ctx.config.janelaDias} dias à frente.` };
      const candidatos = await profissionaisDoServico(servico, profissional_id);
      if (candidatos.length === 0) return { ok: false, erro: "Esse profissional não faz esse serviço." };

      // Reconsulta a agenda imediatamente antes de reservar.
      for (const p of candidatos) {
        if (!(await estaLivre(servico, p, quando))) continue;
        const fim = new Date(quando.getTime() + p.duracao_min * 60_000);
        const resumo = {
          servico: servico.nome,
          profissional: p.nome,
          quando: formatarDataHora(quando, ctx.fuso),
          preco: formatarPreco(servico.tipo_preco, servico.preco_centavos),
          ...(pagamento ? { pagamento: pagamento === "pix" ? "Pix pela conversa" : "presencial" } : {}),
        };
        if (ctx.simulacao) return { ok: true, agendamento: { id: SIMULACAO_ID, ...resumo } }; // igual ao real: a IA não pode tratar como falha

        const chave = sha256([ctx.conversaId, servico.id, p.id, quando.toISOString()].join("|"));
        type RespostaAgendamento = { resultado: string; agendamento?: { id: string; status?: string }; motivo?: string };
        const r = await criarComChave<RespostaAgendamento>(chave, (x) => x.agendamento, async (p_chave) => {
          const { data, error } = await sb.rpc("criar_agendamento", {
            p_empresa: empresa,
            p_profissional: p.id,
            p_servico: servico.id,
            p_cliente: ctx.clienteId,
            p_conversa: ctx.conversaId,
            p_inicio: quando.toISOString(),
            p_fim: fim.toISOString(),
            p_chave,
            p_origem: "ia",
            p_preco_centavos: servico.preco_centavos,
          });
          if (error) throw error;
          return data as RespostaAgendamento;
        });
        if (r.resultado === "conflito") continue; // alguém pegou o horário agora: tenta o próximo profissional
        if (r.resultado === "invalido") return { ok: false, erro: r.motivo ?? "Não foi possível agendar." };

        if (nome_cliente?.trim()) {
          await sb.from("clientes").update({ nome: nome_cliente.trim() }).eq("empresa_id", empresa).eq("id", ctx.clienteId);
        }
        if (r.resultado === "criado") {
          if (pagamento) {
            await sb.from("agendamentos").update({ forma_pagamento: pagamento }).eq("empresa_id", empresa).eq("id", r.agendamento!.id);
          }
          const linhaPagamento = pagamento
            ? `\nPagamento: ${pagamento === "pix" ? "Pix pela conversa (conferir o comprovante)" : "presencial"}`
            : "";
          await aposMudanca(
            r.agendamento!.id,
            "agendamento_criado",
            `📅 *Novo agendamento*\n${nomeCliente(nome_cliente)} (+${ctx.clienteTelefone})\n${resumo.servico} com ${resumo.profissional}\n${resumo.quando}${linhaPagamento}`,
          );
        }
        // Mesmo cliente, mesmo horário: não gastou outra vaga. Sem este aviso a IA diria que marcou dois.
        const repetido =
          r.resultado === "existente" && servico.vagas_por_horario
            ? {
                aviso:
                  "Este agendamento já existia: nenhuma vaga nova foi reservada. Se o cliente quer mais de uma vaga no mesmo horário, use chamar_atendente.",
              }
            : {};
        return { ok: true, agendamento: { id: r.agendamento!.id, ...resumo }, ...repetido };
      }
      return { ok: false, erro: "Esse horário acabou de ficar indisponível. Consulte a disponibilidade de novo e ofereça outras opções." };
    },

    async meusAgendamentos() {
      const { data, error } = await sb
        .from("agendamentos")
        .select("id, periodo, servico_id, profissional_id, servicos(nome), profissionais(nome)")
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId)
        .eq("status", "confirmado")
        .order("criado_em", { ascending: false })
        .limit(20);
      if (error) throw error;
      const agora = Date.now();
      const futuros = (data ?? [])
        .map((a) => ({ ...a, ...lerPeriodo(a.periodo as string) }))
        .filter((a) => a.inicio.getTime() > agora)
        .sort((x, y) => x.inicio.getTime() - y.inicio.getTime());
      return {
        ok: true,
        agendamentos: futuros.map((a) => ({
          id: a.id,
          servico_id: a.servico_id,
          servico: (a.servicos as unknown as { nome: string }).nome,
          profissional_id: a.profissional_id,
          profissional: (a.profissionais as unknown as { nome: string }).nome,
          inicio: dataLocalIso(a.inicio, ctx.fuso),
          quando: formatarDataHora(a.inicio, ctx.fuso),
        })),
      };
    },

    async remarcar({ agendamento_id, novo_inicio, profissional_id }) {
      const { data: atual } = await sb
        .from("agendamentos")
        .select("id, servico_id, profissional_id, periodo, status")
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId) // só agendamentos do próprio cliente
        .eq("id", agendamento_id)
        .maybeSingle();
      if (!atual || atual.status !== "confirmado") return { ok: false, erro: "Agendamento não encontrado para este cliente." };
      const bloqueio = bloqueioDeAlteracao("remarcar", lerPeriodo(atual.periodo as string).inicio);
      if (bloqueio) return { ok: false, erro: bloqueio };
      const quando = localParaData(novo_inicio, ctx.fuso);
      if (!quando) return { ok: false, erro: "Data/hora inválida." };
      if (!dentroDaJanela(quando)) return { ok: false, erro: `Só agendamos até ${ctx.config.janelaDias} dias à frente.` };
      const servico = await carregarServico(atual.servico_id);
      if (!servico) return { ok: false, erro: "Serviço não está mais ativo; chame um atendente." };
      const [p] = await profissionaisDoServico(servico, profissional_id ?? atual.profissional_id);
      if (!p) return { ok: false, erro: "Esse profissional não faz esse serviço." };
      if (!(await estaLivre(servico, p, quando, atual.id))) return { ok: false, erro: "Horário indisponível. Consulte a disponibilidade." };

      const antes = formatarDataHora(lerPeriodo(atual.periodo as string).inicio, ctx.fuso);
      const resumo = { servico: servico.nome, profissional: p.nome, quando: formatarDataHora(quando, ctx.fuso), antes };
      if (ctx.simulacao) return { ok: true, agendamento: { id: atual.id, ...resumo } };

      const { data, error } = await sb.rpc("remarcar_agendamento", {
        p_empresa: empresa,
        p_agendamento: atual.id,
        p_cliente: ctx.clienteId,
        p_inicio: quando.toISOString(),
        p_fim: new Date(quando.getTime() + p.duracao_min * 60_000).toISOString(),
        p_profissional: p.id,
      });
      if (error) throw error;
      const r = data as { resultado: string; motivo?: string };
      if (r.resultado === "conflito") return { ok: false, erro: "Horário acabou de ser ocupado. Consulte de novo." };
      if (r.resultado !== "remarcado") return { ok: false, erro: r.motivo ?? "Não foi possível remarcar." };
      await aposMudanca(
        atual.id,
        "agendamento_remarcado",
        `🔁 *Agendamento remarcado*\n${nomeCliente()} (+${ctx.clienteTelefone})\n${resumo.servico} com ${resumo.profissional}\nDe: ${antes}\nPara: ${resumo.quando}`,
      );
      return { ok: true, agendamento: { id: atual.id, ...resumo } };
    },

    async cancelar({ agendamento_id }) {
      const { data: atual } = await sb
        .from("agendamentos")
        .select("periodo, status")
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId)
        .eq("id", agendamento_id)
        .maybeSingle();
      if (!atual) return { ok: false, erro: "Agendamento não encontrado para este cliente." };
      if (atual.status === "confirmado") {
        const bloqueio = bloqueioDeAlteracao("cancelar", lerPeriodo(atual.periodo as string).inicio);
        if (bloqueio) return { ok: false, erro: bloqueio };
      }
      if (ctx.simulacao) return { ok: true, cancelado: { quando: formatarDataHora(lerPeriodo(atual.periodo as string).inicio, ctx.fuso) } };
      const { data, error } = await sb.rpc("cancelar_agendamento", {
        p_empresa: empresa,
        p_agendamento: agendamento_id,
        p_cliente: ctx.clienteId,
      });
      if (error) throw error;
      const r = data as { resultado: string; agendamento?: { periodo: string; servico_id: string; profissional_id: string } };
      if (r.resultado === "nao_encontrado") return { ok: false, erro: "Agendamento não encontrado para este cliente." };
      if (r.resultado === "ja_cancelado") return { ok: true, ja_estava_cancelado: true };
      const ag = r.agendamento!;
      const nomes = await nomeServicoEProf(ag.servico_id, ag.profissional_id);
      const quando = formatarDataHora(lerPeriodo(ag.periodo).inicio, ctx.fuso);
      await aposMudanca(
        agendamento_id,
        "agendamento_cancelado",
        `❌ *Agendamento cancelado pelo cliente*\n${nomeCliente()} (+${ctx.clienteTelefone})\n${nomes.servico} com ${nomes.profissional}\n${quando}`,
      );
      return { ok: true, cancelado: { ...nomes, quando } };
    },

    async confirmarPresenca({ agendamento_id }) {
      const { data: atual } = await sb
        .from("agendamentos")
        .select("periodo, status")
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId)
        .eq("id", agendamento_id)
        .maybeSingle();
      if (!atual && confirmarReservaMesa) {
        const mesa = await confirmarReservaMesa(agendamento_id); // o id pode ser de uma reserva de mesa
        if (mesa) return mesa;
      }
      if (!atual && ctx.hospedagem) return confirmarReserva(agendamento_id); // o id pode ser de uma reserva
      if (!atual || atual.status !== "confirmado") return { ok: false, erro: "Agendamento não encontrado para este cliente." };
      const quando = formatarDataHora(lerPeriodo(atual.periodo as string).inicio, ctx.fuso);
      if (ctx.simulacao) return { ok: true, presenca_confirmada: { quando } };
      const { error } = await sb
        .from("agendamentos")
        .update({ cliente_confirmou_em: new Date().toISOString() })
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId)
        .eq("id", agendamento_id);
      if (error) throw error;
      return { ok: true, presenca_confirmada: { quando } };
    },

    async chamarAtendente({ motivo }) {
      if (ctx.simulacao) return { ok: true };
      await sb.from("conversas").update({ modo: "humano" }).eq("empresa_id", empresa).eq("id", ctx.conversaId);
      await avisarEmpresa(
        empresa,
        "atendente_solicitado",
        `🙋 *Cliente pedindo atendimento*\n${nomeCliente()} (+${ctx.clienteTelefone})\nMotivo: ${motivo}\nResponda pelo painel ou pelo WhatsApp.`,
        null,
      ).catch((e) => console.error("[aviso]", e));
      return { ok: true, mensagem: "Conversa passada para a equipe. As respostas automáticas ficam pausadas nesta conversa." };
    },
  } satisfies Operacoes as Operacoes;
}

export type { ResultadoFerramenta };
