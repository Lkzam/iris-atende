import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { pagamentosDaAssinatura, STATUS_PAGO } from "./asaas";
import { DIAS_POR_PAGAMENTO, situacaoDaAssinatura, type Situacao } from "./situacao";

export interface AssinaturaDaEmpresa {
  situacao: Situacao;
  valorMensalCentavos: number;
  asaasSubscriptionId: string | null;
  asaasCustomerId: string | null;
  diasTolerancia: number;
}

/**
 * Lê a assinatura e a configuração de cobrança. Sem linha ou sem a tabela (migração ainda não rodou):
 * devolve null e quem chamou LIBERA, para um deploy fora de ordem não derrubar o atendimento de ninguém.
 */
export async function assinaturaDaEmpresa(empresaId: string, sb: SupabaseClient = supabaseAdmin()): Promise<AssinaturaDaEmpresa | null> {
  const [{ data: a, error: e1 }, { data: cfg }] = await Promise.all([
    sb
      .from("assinaturas")
      .select("teste_ate, pago_ate, bloqueada, isenta, motivo_bloqueio, valor_mensal_centavos, asaas_subscription_id, asaas_customer_id")
      .eq("empresa_id", empresaId)
      .maybeSingle(),
    sb.from("cobranca_config").select("dias_tolerancia").maybeSingle(),
  ]);
  if (e1 || !a) {
    if (e1) console.error("[assinatura] leitura", e1.message);
    return null;
  }
  const diasTolerancia = cfg?.dias_tolerancia ?? 5;
  return {
    situacao: situacaoDaAssinatura(a, new Date(), diasTolerancia),
    valorMensalCentavos: a.valor_mensal_centavos,
    asaasSubscriptionId: a.asaas_subscription_id,
    asaasCustomerId: a.asaas_customer_id,
    diasTolerancia,
  };
}

/** A IA pode responder por esta empresa? (sem assinatura legível = libera; ver acima) */
export async function iaLiberadaParaEmpresa(empresaId: string): Promise<boolean> {
  const a = await assinaturaDaEmpresa(empresaId);
  return !a || a.situacao.estado !== "bloqueada";
}

/**
 * Puxa do Asaas os pagamentos confirmados da assinatura e registra os novos (+30 dias cada).
 * É a ÚNICA forma de liberar dias por pagamento: o webhook só dispara esta leitura, então um webhook falso
 * não consegue dar acesso a ninguém. Idempotente (o id do pagamento é único no banco).
 */
export async function sincronizarPagamentos(empresaId: string): Promise<{ novos: number; validade: string | null }> {
  const sb = supabaseAdmin();
  const { data: a } = await sb.from("assinaturas").select("asaas_subscription_id").eq("empresa_id", empresaId).maybeSingle();
  if (!a?.asaas_subscription_id) return { novos: 0, validade: null };
  const pagos = (await pagamentosDaAssinatura(a.asaas_subscription_id))
    .filter((p) => STATUS_PAGO.includes(p.status))
    .sort((x, y) => (x.paymentDate ?? x.dueDate).localeCompare(y.paymentDate ?? y.dueDate));
  let novos = 0;
  let validade: string | null = null;
  for (const p of pagos) {
    const quando = p.clientPaymentDate ?? p.paymentDate ?? p.confirmedDate ?? p.dueDate;
    const { data, error } = await sb.rpc("registrar_pagamento", {
      p_empresa: empresaId,
      p_asaas_payment_id: p.id,
      p_valor_centavos: Math.round(p.value * 100),
      p_pago_em: new Date(`${quando.slice(0, 10)}T12:00:00-03:00`).toISOString(),
      p_dias: DIAS_POR_PAGAMENTO,
    });
    if (error) throw error;
    if (data) {
      novos++;
      validade = data as string;
    }
  }
  return { novos, validade };
}
