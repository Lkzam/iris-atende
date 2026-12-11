import "server-only";
import { DateTime } from "luxon";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { contaGoogleDaEmpresa } from "@/lib/google/conta";
import { cancelarEvento, idEventoDoAgendamento, salvarEvento } from "@/lib/google/calendario";
import { centavosEmReais, noitesEntre } from "./regras";

const STATUS_TEXTO: Record<string, string> = {
  aguardando_sinal: "AGUARDANDO SINAL",
  confirmada: "confirmada",
  concluida: "concluída",
  nao_compareceu: "não compareceu",
};

/**
 * Leva a reserva para a agenda padrão do Google como evento de dia inteiro (da entrada até o dia da saída).
 * Idempotente pelo ID do evento (vem do ID da reserva). O painel é a fonte da verdade.
 */
export async function sincronizarReserva(reservaId: string): Promise<void> {
  const sb = supabaseAdmin();
  const { data: r } = await sb
    .from("reservas")
    .select(
      "id, empresa_id, status, entrada, saida, hospedes, valor_centavos, sinal_centavos, nome_hospede, observacao, google_event_id, google_calendario, google_sync, quartos(nome), clientes(nome, telefone), empresas(nome, fuso)",
    )
    .eq("id", reservaId)
    .single();
  if (!r || r.google_sync === "ok" || r.google_sync === "nao_aplicavel") return;

  try {
    const conta = await contaGoogleDaEmpresa(r.empresa_id);
    if (!conta) {
      await sb.from("reservas").update({ google_sync: "nao_aplicavel", google_erro: null }).eq("id", r.id);
      return;
    }
    const quarto = (r.quartos as unknown as { nome: string }).nome;
    const cliente = r.clientes as unknown as { nome: string | null; telefone: string } | null;
    const empresa = r.empresas as unknown as { nome: string; fuso: string };
    const calendario = r.google_calendario ?? conta.calendarioPadrao;
    const eventoId = r.google_event_id ?? idEventoDoAgendamento(r.id);
    const hospede = r.nome_hospede ?? cliente?.nome ?? (cliente ? `+${cliente.telefone}` : "Hóspede");

    if (r.status === "cancelada") {
      if (r.google_event_id) await cancelarEvento(conta.accessToken, calendario, r.google_event_id);
    } else {
      const noites = noitesEntre(r.entrada, r.saida);
      await salvarEvento(conta.accessToken, calendario, {
        id: eventoId,
        titulo: `🏨 ${quarto} - ${hospede}${r.status === "aguardando_sinal" ? " (aguardando sinal)" : ""}`,
        descricao: [
          `Reserva pelo atendimento da ${empresa.nome}.`,
          `Hóspede: ${hospede}${cliente ? ` (WhatsApp +${cliente.telefone})` : ""}`,
          `${r.hospedes} hóspede(s) · ${noites} noite(s) · total ${centavosEmReais(r.valor_centavos)}`,
          r.sinal_centavos ? `Sinal: ${centavosEmReais(r.sinal_centavos)}` : "",
          `Situação: ${STATUS_TEXTO[r.status] ?? r.status}`,
          r.observacao ? `Obs.: ${r.observacao}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        inicio: new Date(),
        fim: new Date(),
        fuso: empresa.fuso,
        // Inclui o dia da saída no calendário (o Google usa fim exclusivo), para a equipe ver o check-out.
        dias: { inicio: r.entrada, fim: DateTime.fromISO(r.saida).plus({ days: 1 }).toISODate()! },
      });
    }
    await sb
      .from("reservas")
      .update({ google_sync: "ok", google_erro: null, google_event_id: eventoId, google_calendario: calendario })
      .eq("id", r.id);
  } catch (erro) {
    await sb
      .from("reservas")
      .update({ google_sync: "erro", google_erro: String((erro as Error).message).slice(0, 500) })
      .eq("id", r.id);
  }
}

export async function sincronizarReservasPendentes(limite = 20) {
  const { data } = await supabaseAdmin()
    .from("reservas")
    .select("id")
    .in("google_sync", ["pendente", "erro"])
    .order("atualizado_em")
    .limit(limite);
  for (const r of data ?? []) await sincronizarReserva(r.id);
  return data?.length ?? 0;
}
