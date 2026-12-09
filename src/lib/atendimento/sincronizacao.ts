import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { contaGoogleDaEmpresa } from "@/lib/google/conta";
import { cancelarEvento, idEventoDoAgendamento, salvarEvento } from "@/lib/google/calendario";
import { lerPeriodo } from "./formatos";

/**
 * Leva o agendamento para o Google Agenda (criar, mover ou apagar o evento).
 * Idempotente: o ID do evento vem do ID do agendamento, então repetir não duplica.
 * Regra para edições manuais: eventos criados à mão na agenda bloqueiam horários (contam como ocupados),
 * mas mudanças feitas direto no Google em eventos do sistema NÃO voltam para cá: o painel é a fonte da verdade.
 */
export async function sincronizarAgendamento(agendamentoId: string): Promise<void> {
  const sb = supabaseAdmin();
  const { data: ag } = await sb
    .from("agendamentos")
    .select(
      "id, empresa_id, status, periodo, observacao, forma_pagamento, pagamento_confirmado_em, google_event_id, google_calendario, google_sync, servicos(nome), profissionais(nome, google_calendar_id), clientes(nome, telefone), empresas(nome, fuso)",
    )
    .eq("id", agendamentoId)
    .single();
  if (!ag || ag.google_sync === "ok" || ag.google_sync === "nao_aplicavel") return;

  try {
    const conta = await contaGoogleDaEmpresa(ag.empresa_id);
    if (!conta) {
      await sb.from("agendamentos").update({ google_sync: "nao_aplicavel", google_erro: null }).eq("id", ag.id);
      return;
    }
    const prof = ag.profissionais as unknown as { nome: string; google_calendar_id: string | null };
    const servico = ag.servicos as unknown as { nome: string };
    const cliente = ag.clientes as unknown as { nome: string | null; telefone: string };
    const empresa = ag.empresas as unknown as { nome: string; fuso: string };
    const calendario = prof.google_calendar_id || conta.calendarioPadrao;
    const eventoId = ag.google_event_id ?? idEventoDoAgendamento(ag.id);

    if (ag.status === "cancelado") {
      if (ag.google_event_id) await cancelarEvento(conta.accessToken, ag.google_calendario ?? calendario, ag.google_event_id);
    } else {
      // Trocou de profissional com outra agenda: tira o evento da agenda antiga.
      if (ag.google_event_id && ag.google_calendario && ag.google_calendario !== calendario) {
        await cancelarEvento(conta.accessToken, ag.google_calendario, ag.google_event_id);
      }
      const { inicio, fim } = lerPeriodo(ag.periodo as string);
      await salvarEvento(conta.accessToken, calendario, {
        id: eventoId,
        titulo: `${servico.nome} - ${cliente.nome ?? cliente.telefone} (${prof.nome})`,
        descricao: `Agendado pelo atendimento automático da ${empresa.nome}.\nCliente: ${cliente.nome ?? "-"}\nWhatsApp: +${cliente.telefone}${ag.observacao ? `\nObs.: ${ag.observacao}` : ""}${ag.forma_pagamento ? `\nPagamento: ${ag.forma_pagamento === "pix" ? (ag.pagamento_confirmado_em ? "Pix recebido (conferido no painel)" : "Pix pela conversa, A CONFERIR") : "presencial"}` : ""}`,
        inicio,
        fim,
        fuso: empresa.fuso,
      });
    }
    await sb
      .from("agendamentos")
      .update({ google_sync: "ok", google_erro: null, google_event_id: eventoId, google_calendario: calendario })
      .eq("id", ag.id);
  } catch (erro) {
    await sb
      .from("agendamentos")
      .update({ google_sync: "erro", google_erro: String((erro as Error).message).slice(0, 500) })
      .eq("id", ag.id);
  }
}

export async function sincronizarPendentes(limite = 20) {
  const { data } = await supabaseAdmin()
    .from("agendamentos")
    .select("id")
    .in("google_sync", ["pendente", "erro"])
    .order("atualizado_em")
    .limit(limite);
  for (const a of data ?? []) await sincronizarAgendamento(a.id);
  return data?.length ?? 0;
}
