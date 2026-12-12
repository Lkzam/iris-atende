import "server-only";
import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sha256 } from "@/lib/cripto";
import { criarComChave } from "@/lib/atendimento/chave";
import { areasQueFecham } from "@/lib/fechamentos";
import type { ContextoConversa, Operacoes, ResultadoFerramenta } from "@/lib/agente/tipos";
import { avisarEmpresa, type TipoAviso } from "@/lib/atendimento/avisos";
import { lerPeriodo } from "@/lib/atendimento/formatos";
import { bloqueioDeAlteracao, faltaNome } from "@/lib/atendimento/regras";
import { horariosLivres, problemaDoPedido, quandoCurto, type HorarioReserva, type RegrasMesa, type TipoMesa } from "./regras";
import { sincronizarReservaMesa } from "./google";

type MetodosMesa = Pick<
  Required<Operacoes>,
  "consultarMesas" | "reservarMesa" | "minhasReservasMesa" | "remarcarReservaMesa" | "cancelarReservaMesa"
>;

const SIMULACAO_ID = "00000000-0000-4000-8000-000000000002";

type Resposta = { resultado: string; reserva?: { id: string; mesa_id: string; status?: string }; motivo?: string; maximo?: number };

/** Ferramentas de reserva de mesa da IA. Empresa e cliente vêm do contexto do servidor, nunca do modelo. */
export function operacoesDeMesa(
  ctx: ContextoConversa,
  regras: RegrasMesa,
  sb: SupabaseClient,
): MetodosMesa & { confirmarReservaMesa(id: string): Promise<ResultadoFerramenta | null> } {
  const empresa = ctx.empresaId;
  const quando = (d: Date) => quandoCurto(d, ctx.fuso);

  async function mesasAtivas(): Promise<(TipoMesa & { nome: string })[]> {
    const { data, error } = await sb.from("mesas").select("id, nome, lugares, quantidade").eq("empresa_id", empresa).eq("ativo", true);
    if (error) throw error;
    return data ?? [];
  }

  async function ocupacaoDoDia(data: string) {
    const dia = DateTime.fromISO(data, { zone: ctx.fuso });
    const de = dia.startOf("day").toISO()!;
    const ate = dia.endOf("day").plus({ minutes: regras.duracaoMin }).toISO()!;
    const faixa = `[${de},${ate})`;
    const [horarios, reservas, fechados] = await Promise.all([
      sb.from("mesa_horarios").select("dia_semana, inicio, fim").eq("empresa_id", empresa),
      sb.from("reservas_mesa").select("mesa_id, periodo").eq("empresa_id", empresa).eq("status", "confirmada").overlaps("periodo", faixa),
      sb
        .from("bloqueios")
        .select("periodo")
        .eq("empresa_id", empresa)
        .is("profissional_id", null)
        .in("area", areasQueFecham("mesas"))
        .overlaps("periodo", faixa),
    ]);
    if (horarios.error) throw horarios.error;
    if (reservas.error) throw reservas.error;
    return {
      horarios: (horarios.data ?? []) as HorarioReserva[],
      reservas: (reservas.data ?? []).map((r) => ({ mesa_id: r.mesa_id as string, ...lerPeriodo(r.periodo as string) })),
      fechados: (fechados.data ?? []).map((b) => lerPeriodo(b.periodo as string)),
    };
  }

  function nomeCliente(nome?: string | null) {
    return nome?.trim() || ctx.clienteNome || `cliente +${ctx.clienteTelefone}`;
  }

  async function aposMudanca(reservaId: string, tipo: TipoAviso, texto: string) {
    await sincronizarReservaMesa(reservaId).catch((e) => console.error("[google] mesa", e));
    await avisarEmpresa(empresa, tipo, texto, null, null, reservaId).catch((e) => console.error("[aviso]", e));
  }

  function erroDoBanco(r: Resposta): ResultadoFerramenta {
    if (r.resultado === "lotado") return { ok: false, erro: "Esse horário lotou agora. Consulte de novo e ofereça outro horário." };
    if (r.resultado === "grupo_grande") {
      return { ok: false, erro: `Grupo acima de ${r.maximo} pessoas: a reserva é combinada com a equipe. Use chamar_atendente.` };
    }
    if (r.resultado === "sem_mesa") return { ok: false, erro: "Nenhuma mesa comporta esse grupo. Use chamar_atendente." };
    return { ok: false, erro: r.motivo ?? "Não foi possível reservar." };
  }

  const regrasParaCliente = {
    tolerancia: `a mesa fica segurada por ${regras.toleranciaMin} minutos depois do horário`,
    tempo_de_mesa: `${regras.duracaoMin} minutos`,
  };

  /** Reserva ativa do próprio cliente. */
  async function minhaReserva(id: string) {
    const { data } = await sb
      .from("reservas_mesa")
      .select("id, periodo, pessoas, status")
      .eq("empresa_id", empresa)
      .eq("cliente_id", ctx.clienteId)
      .eq("id", id)
      .maybeSingle();
    return data ? { ...data, ...lerPeriodo(data.periodo as string) } : null;
  }

  async function validarHorario(inicioLocal: string, pessoas: number, ignorar?: string): Promise<string | null> {
    const inicio = DateTime.fromISO(inicioLocal, { zone: ctx.fuso });
    if (!inicio.isValid) return "Horário inválido. Use AAAA-MM-DDTHH:MM.";
    if (inicio > DateTime.now().plus({ days: regras.janelaDias })) return `Só aceitamos reservas até ${regras.janelaDias} dias à frente.`;
    const mesas = await mesasAtivas();
    const problema = problemaDoPedido(pessoas, mesas, regras);
    if (problema) return problema;
    const dia = await ocupacaoDoDia(inicio.toISODate()!);
    const base = { data: inicio.toISODate()!, pessoas, ...dia, mesas, regras, agora: new Date(), fuso: ctx.fuso };
    // Remarcação: a própria reserva ainda ocupa a mesa e o banco a desconta. Aqui só conferimos se o horário existe.
    if (ignorar) {
      const existe = horariosLivres({ ...base, reservas: [] });
      return existe.some((t) => t.toMillis() === inicio.toMillis()) ? null : "Esse horário não está entre os horários de reserva. Use consultar_mesas.";
    }
    const livres = horariosLivres(base);
    return livres.some((t) => t.toMillis() === inicio.toMillis()) ? null : "Esse horário não está livre. Use consultar_mesas e ofereça outro.";
  }

  return {
    async consultarMesas({ data, pessoas, a_partir_das }) {
      const mesas = await mesasAtivas();
      if (mesas.length === 0) return { ok: false, erro: "Nenhuma mesa cadastrada. Use chamar_atendente." };
      const problema = problemaDoPedido(pessoas, mesas, regras);
      if (problema) return { ok: false, erro: problema };
      const hoje = DateTime.now().setZone(ctx.fuso).toISODate()!;
      if (data < hoje) return { ok: false, erro: "Essa data já passou." };
      const dia = await ocupacaoDoDia(data);
      let livres = horariosLivres({ data, pessoas, ...dia, mesas, regras, agora: new Date(), fuso: ctx.fuso });
      if (a_partir_das) livres = livres.filter((t) => t.toFormat("HH:mm") >= a_partir_das);
      const todos = dia.horarios.length === 0;
      return {
        ok: true,
        data,
        pessoas,
        horarios_livres: livres.map((t) => t.toFormat("HH:mm")),
        ...(livres.length === 0
          ? { aviso: todos ? "O restaurante não tem horários de reserva cadastrados. Use chamar_atendente." : "Sem mesa livre nesse dia para esse grupo. Ofereça outro dia." }
          : {}),
        regras: regrasParaCliente,
      };
    },

    async reservarMesa({ inicio, pessoas, nome_cliente, observacao }) {
      if (faltaNome(ctx.config, nome_cliente)) {
        return { ok: false, erro: "Pergunte o nome do cliente e chame reservar_mesa de novo com nome_cliente." };
      }
      const problema = await validarHorario(inicio, pessoas);
      if (problema) return { ok: false, erro: problema };
      const data = DateTime.fromISO(inicio, { zone: ctx.fuso }).toJSDate();
      const resumo = { quando: quando(data), pessoas, ...regrasParaCliente };
      if (ctx.simulacao) return { ok: true, reserva: { id: SIMULACAO_ID, ...resumo } };

      const chave = sha256([ctx.conversaId, inicio, String(pessoas)].join("|"));
      const res = await criarComChave<Resposta>(chave, (x) => x.reserva, async (p_chave) => {
        const { data: r, error } = await sb.rpc("criar_reserva_mesa", {
          p_empresa: empresa,
          p_cliente: ctx.clienteId,
          p_conversa: ctx.conversaId,
          p_inicio: data.toISOString(),
          p_pessoas: pessoas,
          p_chave,
          p_origem: "ia",
          p_nome_cliente: nome_cliente?.trim() || null,
          p_observacao: observacao?.trim() || null,
        });
        if (error) throw error;
        return r as Resposta;
      });
      if (res.resultado !== "criado" && res.resultado !== "existente") return erroDoBanco(res);
      if (nome_cliente?.trim()) {
        await sb.from("clientes").update({ nome: nome_cliente.trim() }).eq("empresa_id", empresa).eq("id", ctx.clienteId);
      }
      if (res.resultado === "criado") {
        await aposMudanca(
          res.reserva!.id,
          "mesa_reservada",
          [
            "🍽️ *Nova reserva de mesa*",
            `${nomeCliente(nome_cliente)} (+${ctx.clienteTelefone})`,
            `${quando(data)} · ${pessoas} pessoa${pessoas > 1 ? "s" : ""}`,
            observacao?.trim() ? `Obs.: ${observacao.trim()}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        );
      }
      return { ok: true, reserva: { id: res.reserva!.id, ...resumo } };
    },

    async minhasReservasMesa() {
      const { data, error } = await sb
        .from("reservas_mesa")
        .select("id, periodo, pessoas, observacao")
        .eq("empresa_id", empresa)
        .eq("cliente_id", ctx.clienteId)
        .eq("status", "confirmada")
        .overlaps("periodo", `[${new Date().toISOString()},)`)
        .limit(20);
      if (error) throw error;
      const lista = (data ?? [])
        .map((x) => ({ ...x, ...lerPeriodo(x.periodo as string) }))
        .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
      return {
        ok: true,
        reservas: lista.map((x) => ({ id: x.id, quando: quando(x.inicio), pessoas: x.pessoas, observacao: x.observacao })),
      };
    },

    async remarcarReservaMesa({ reserva_id, novo_inicio, pessoas }) {
      const atual = await minhaReserva(reserva_id);
      if (!atual || atual.status !== "confirmada") return { ok: false, erro: "Reserva não encontrada para este cliente." };
      const bloqueio = bloqueioDeAlteracao(ctx.config, "remarcar", atual.inicio);
      if (bloqueio) return { ok: false, erro: bloqueio };
      const grupo = pessoas ?? atual.pessoas;
      const problema = await validarHorario(novo_inicio, grupo, atual.id);
      if (problema) return { ok: false, erro: problema };
      const novo = DateTime.fromISO(novo_inicio, { zone: ctx.fuso }).toJSDate();
      const antes = quando(atual.inicio);
      if (ctx.simulacao) return { ok: true, reserva: { id: atual.id, quando: quando(novo), pessoas: grupo, antes } };

      const { data, error } = await sb.rpc("remarcar_reserva_mesa", {
        p_empresa: empresa,
        p_reserva: atual.id,
        p_cliente: ctx.clienteId,
        p_inicio: novo.toISOString(),
        p_pessoas: grupo,
        p_origem: "ia",
      });
      if (error) throw error;
      const res = data as Resposta;
      if (res.resultado !== "remarcado") return erroDoBanco(res);
      await aposMudanca(
        atual.id,
        "mesa_remarcada",
        `🔁 *Reserva de mesa alterada*\n${nomeCliente()} (+${ctx.clienteTelefone})\nDe: ${antes}\nPara: ${quando(novo)} · ${grupo} pessoa${grupo > 1 ? "s" : ""}`,
      );
      return { ok: true, reserva: { id: atual.id, quando: quando(novo), pessoas: grupo, antes } };
    },

    async cancelarReservaMesa({ reserva_id }) {
      const atual = await minhaReserva(reserva_id);
      if (!atual) return { ok: false, erro: "Reserva não encontrada para este cliente." };
      if (atual.status === "confirmada") {
        const bloqueio = bloqueioDeAlteracao(ctx.config, "cancelar", atual.inicio);
        if (bloqueio) return { ok: false, erro: bloqueio };
      }
      if (ctx.simulacao) return { ok: true, cancelada: { quando: quando(atual.inicio) } };
      const { data, error } = await sb.rpc("cancelar_reserva_mesa", {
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
        "mesa_cancelada",
        `❌ *Reserva de mesa cancelada pelo cliente*\n${nomeCliente()} (+${ctx.clienteTelefone})\n${quando(atual.inicio)} · ${atual.pessoas} pessoa(s)`,
      );
      return { ok: true, cancelada: { quando: quando(atual.inicio) } };
    },

    /** Cliente respondeu "confirmo" ao lembrete da reserva de mesa. null = o id não é de reserva de mesa. */
    async confirmarReservaMesa(id: string) {
      const r = await minhaReserva(id);
      if (!r) return null;
      if (r.status !== "confirmada") return { ok: false, erro: "Reserva de mesa não está ativa." };
      if (!ctx.simulacao) {
        const { error } = await sb.from("reservas_mesa").update({ cliente_confirmou_em: new Date().toISOString() }).eq("empresa_id", empresa).eq("id", id);
        if (error) throw error;
      }
      return { ok: true, presenca_confirmada: { quando: quando(r.inicio) } };
    },
  };
}
