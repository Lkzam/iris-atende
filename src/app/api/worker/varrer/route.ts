import { env } from "@/lib/env";
import { iguaisSemVazarTempo } from "@/lib/cripto";
import { processarPendentesAtrasadas } from "@/lib/atendimento/worker";
import { reenviarAvisosPendentes } from "@/lib/atendimento/avisos";
import { sincronizarPendentes } from "@/lib/atendimento/sincronizacao";
import { reenviarRespostasPendentes } from "@/lib/atendimento/reenvio";

export const maxDuration = 300;

/**
 * Varredura: refaz o que ficou para trás (mensagens sem resposta, respostas que não saíram pelo WhatsApp,
 * avisos que falharam, Google fora do ar).
 * Chame a cada minuto (Supabase pg_cron ou Vercel Cron) com Authorization: Bearer CRON_SECRET.
 */
export async function GET(request: Request) {
  const recebido = request.headers.get("authorization") ?? "";
  if (!iguaisSemVazarTempo(recebido, `Bearer ${env("CRON_SECRET")}`)) {
    return new Response("não autorizado", { status: 401 });
  }
  const [conversas, respostas, avisos, agenda] = await Promise.all([
    processarPendentesAtrasadas(),
    reenviarRespostasPendentes(),
    reenviarAvisosPendentes(),
    sincronizarPendentes(),
  ]);
  return Response.json({ ok: true, conversas, respostas, avisos, agenda });
}
