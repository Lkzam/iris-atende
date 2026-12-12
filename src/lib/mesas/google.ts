import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { contaGoogleDaEmpresa } from "@/lib/google/conta";
import { cancelarEvento, idEventoDoAgendamento, salvarEvento } from "@/lib/google/calendario";
import { lerPeriodo } from "@/lib/atendimento/formatos";

const STATUS_TEXTO: Record<string, string> = { confirmada: "confirmada", concluida: "concluída", nao_compareceu: "não compareceu" };

/** Leva a reserva de mesa para a agenda padrão do Google (evento com horário). Idempotente pelo ID do evento. */
export async function sincronizarReservaMesa(reservaId: string): Promise<void> {
  const sb = supabaseAdmin();
  const { data: r } = await sb
    .from("reservas_mesa")
    .select(
      "id, empresa_id, status, periodo, pessoas, nome_cliente, observacao, google_event_id, google_calendario, google_sync, mesas(nome), clientes(nome, telefone), empresas(nome, fuso)",
    )
    .eq("id", reservaId)
    .single();
  if (!r || r.google_sync === "ok" || r.google_sync === "nao_aplicavel") return;

  try {
    const conta = await contaGoogleDaEmpresa(r.empresa_id);
    if (!conta) {
      await sb.from("reservas_mesa").update({ google_sync: "nao_aplicavel", google_erro: null }).eq("id", r.id);
      return;
    }
    const cliente = r.clientes as unknown as { nome: string | null; telefone: string } | null;
    const empresa = r.empresas as unknown as { nome: string; fuso: string };
    const mesa = (r.mesas as unknown as { nome: string }).nome;
    const calendario = r.google_calendario ?? conta.calendarioPadrao;
    const eventoId = r.google_event_id ?? idEventoDoAgendamento(r.id);
    const nome = r.nome_cliente ?? cliente?.nome ?? (cliente ? `+${cliente.telefone}` : "Cliente");
    const { inicio, fim } = lerPeriodo(r.periodo as string);

    if (r.status === "cancelada") {
      if (r.google_event_id) await cancelarEvento(conta.accessToken, calendario, r.google_event_id);
    } else {
      await salvarEvento(conta.accessToken, calendario, {
        id: eventoId,
        titulo: `🍽️ Mesa ${r.pessoas} pessoa${r.pessoas > 1 ? "s" : ""} - ${nome}`,
        descricao: [
          `Reserva de mesa pelo atendimento da ${empresa.nome}.`,
          `Cliente: ${nome}${cliente ? ` (WhatsApp +${cliente.telefone})` : ""}`,
          `${r.pessoas} pessoa(s) · ${mesa}`,
          `Situação: ${STATUS_TEXTO[r.status] ?? r.status}`,
          r.observacao ? `Obs.: ${r.observacao}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        inicio,
        fim,
        fuso: empresa.fuso,
      });
    }
    await sb
      .from("reservas_mesa")
      .update({ google_sync: "ok", google_erro: null, google_event_id: eventoId, google_calendario: calendario })
      .eq("id", r.id);
  } catch (erro) {
    await sb
      .from("reservas_mesa")
      .update({ google_sync: "erro", google_erro: String((erro as Error).message).slice(0, 500) })
      .eq("id", r.id);
  }
}

export async function sincronizarReservasMesaPendentes(limite = 20) {
  const { data } = await supabaseAdmin()
    .from("reservas_mesa")
    .select("id")
    .in("google_sync", ["pendente", "erro"])
    .order("atualizado_em")
    .limit(limite);
  for (const r of data ?? []) await sincronizarReservaMesa(r.id);
  return data?.length ?? 0;
}
