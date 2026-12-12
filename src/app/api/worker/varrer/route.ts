import { env } from "@/lib/env";
import { iguaisSemVazarTempo } from "@/lib/cripto";
import { processarPendentesAtrasadas } from "@/lib/atendimento/worker";
import { reenviarAvisosPendentes } from "@/lib/atendimento/avisos";
import { sincronizarPendentes } from "@/lib/atendimento/sincronizacao";
import { reenviarRespostasPendentes } from "@/lib/atendimento/reenvio";
import { avisarQuedasDeWhatsApp } from "@/lib/atendimento/queda-aviso";
import { enviarLembretes } from "@/lib/atendimento/lembretes";
import { enviarLembretesDeReserva, expirarSinaisVencidos } from "@/lib/reservas/varredura";
import { sincronizarReservasPendentes } from "@/lib/reservas/google";
import { enviarLembretesDeMesa } from "@/lib/mesas/varredura";
import { sincronizarReservasMesaPendentes } from "@/lib/mesas/google";

export const maxDuration = 300;

/**
 * Varredura: refaz o que ficou para trás (mensagens sem resposta, respostas que não saíram pelo WhatsApp,
 * avisos que falharam, Google fora do ar), manda os lembretes e avisa por e-mail quem ficou com o WhatsApp caído.
 * Chame a cada minuto (Supabase pg_cron ou Vercel Cron) com Authorization: Bearer CRON_SECRET.
 */
export async function GET(request: Request) {
  const recebido = request.headers.get("authorization") ?? "";
  if (!iguaisSemVazarTempo(recebido, `Bearer ${env("CRON_SECRET")}`)) {
    return new Response("não autorizado", { status: 401 });
  }
  // Cada parte isolada: uma falhar (ex.: SMTP fora) não impede as outras.
  const parte = <T,>(nome: string, p: Promise<T>) =>
    p.catch((erro) => {
      console.error(`[varrer] ${nome}`, erro);
      return -1;
    });
  const [conversas, respostas, avisos, agenda, lembretes, quedas, sinais, lembretesReserva, reservasGoogle, lembretesMesa, mesasGoogle] = await Promise.all([
    parte("conversas", processarPendentesAtrasadas()),
    parte("respostas", reenviarRespostasPendentes()),
    parte("avisos", reenviarAvisosPendentes()),
    parte("agenda", sincronizarPendentes()),
    parte("lembretes", enviarLembretes()),
    parte("quedas", avisarQuedasDeWhatsApp()),
    parte("sinais", expirarSinaisVencidos()),
    parte("lembretes de reserva", enviarLembretesDeReserva()),
    parte("reservas no Google", sincronizarReservasPendentes()),
    parte("lembretes de mesa", enviarLembretesDeMesa()),
    parte("mesas no Google", sincronizarReservasMesaPendentes()),
  ]);
  return Response.json({ ok: true, conversas, respostas, avisos, agenda, lembretes, quedas, sinais, lembretesReserva, reservasGoogle, lembretesMesa, mesasGoogle });
}
