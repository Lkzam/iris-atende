import { env } from "@/lib/env";
import { iguaisSemVazarTempo } from "@/lib/cripto";
import { processarPendentesAtrasadas } from "@/lib/atendimento/worker";
import { reenviarAvisosPendentes } from "@/lib/atendimento/avisos";
import { sincronizarPendentes } from "@/lib/atendimento/sincronizacao";

export const maxDuration = 300;

/**
 * Varredura: refaz o que ficou para trás (mensagens sem resposta, avisos que falharam, Google fora do ar).
 * Chame a cada minuto (Supabase pg_cron ou Vercel Cron) com Authorization: Bearer CRON_SECRET.
 */
export async function GET(request: Request) {
  const recebido = request.headers.get("authorization") ?? "";
  if (!iguaisSemVazarTempo(recebido, `Bearer ${env("CRON_SECRET")}`)) {
    return new Response("não autorizado", { status: 401 });
  }
  const [conversas, avisos, agenda] = await Promise.all([
    processarPendentesAtrasadas(),
    reenviarAvisosPendentes(),
    sincronizarPendentes(),
  ]);
  return Response.json({ ok: true, conversas, avisos, agenda });
}
