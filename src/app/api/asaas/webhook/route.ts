import { env, temEnv } from "@/lib/env";
import { iguaisSemVazarTempo } from "@/lib/cripto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { PREFIXO_REFERENCIA } from "@/lib/assinatura/asaas";
import { sincronizarPagamentos } from "@/lib/assinatura/servidor";

const EVENTOS_DE_PAGAMENTO = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Webhook do Asaas. A MESMA conta recebe pagamentos do XMLBOT e do Verificador: o que não for do Iris
 * (externalReference "IRIS:<empresa>" ou assinatura conhecida) responde 200 e é ignorado, senão o Asaas
 * pausa a fila de webhooks por erro.
 *
 * Segurança: token no header asaas-access-token (comparação em tempo constante). E mesmo com token válido
 * o corpo NÃO libera nada: ele só diz "olhe a empresa X"; os dias vêm da leitura dos pagamentos no Asaas.
 */
export async function POST(request: Request) {
  if (!temEnv("ASAAS_WEBHOOK_TOKEN")) return new Response("webhook não configurado", { status: 503 });
  const recebido = request.headers.get("asaas-access-token") ?? "";
  if (!iguaisSemVazarTempo(recebido, env("ASAAS_WEBHOOK_TOKEN"))) return new Response("não autorizado", { status: 401 });

  let corpo: { event?: string; payment?: { subscription?: string | null; externalReference?: string | null } };
  try {
    corpo = await request.json();
  } catch {
    return new Response("json inválido", { status: 400 });
  }
  if (!EVENTOS_DE_PAGAMENTO.includes(String(corpo.event))) return Response.json({ ok: true, ignorado: "evento" });

  const empresaId = await empresaDoPagamento(corpo.payment ?? {});
  if (!empresaId) return Response.json({ ok: true, ignorado: "não é do Iris Atende" });

  try {
    const r = await sincronizarPagamentos(empresaId);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    console.error("[asaas] webhook", e);
    return new Response("erro ao sincronizar", { status: 500 }); // o Asaas tenta de novo
  }
}

async function empresaDoPagamento(p: { subscription?: string | null; externalReference?: string | null }): Promise<string | null> {
  const ref = p.externalReference ?? "";
  if (ref.startsWith(PREFIXO_REFERENCIA) && UUID.test(ref.slice(PREFIXO_REFERENCIA.length))) {
    return ref.slice(PREFIXO_REFERENCIA.length);
  }
  if (!p.subscription) return null;
  const { data } = await supabaseAdmin().from("assinaturas").select("empresa_id").eq("asaas_subscription_id", p.subscription).maybeSingle();
  return data?.empresa_id ?? null;
}
