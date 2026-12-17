import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { pagamentosDaAssinatura, STATUS_PAGO } from "./asaas";
import { DIAS_POR_PAGAMENTO, situacaoDaAssinatura, type Situacao } from "./situacao";
import { situacaoDoTeto, type SituacaoTeto } from "./teto";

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

export interface TetoDaEmpresa extends SituacaoTeto {
  /** Mês ('2026-12') em que a empresa já foi avisada de que bateu o teto. */
  avisadoMes: string | null;
}

/**
 * Gasto de IA do mês contra o teto (o da empresa ou o padrão). Isenta não tem teto.
 * Erro de leitura ou migração 0009 não rodada → null, e quem chamou LIBERA (mesma regra da assinatura).
 */
export async function tetoDaEmpresa(empresaId: string): Promise<TetoDaEmpresa | null> {
  const sb = supabaseAdmin();
  const [{ data: a, error: e1 }, { data: cfg, error: e2 }, { data: gasto, error: e3 }] = await Promise.all([
    sb.from("assinaturas").select("isenta, teto_ia_usd_mes, teto_avisado_mes").eq("empresa_id", empresaId).maybeSingle(),
    sb.from("cobranca_config").select("teto_ia_usd_mes").maybeSingle(),
    sb.rpc("gasto_ia_do_mes", { p_empresa: empresaId }),
  ]);
  if (e1 || e2 || e3 || !a || !cfg) {
    const e = e1 ?? e2 ?? e3;
    if (e) console.error("[teto]", e.message);
    return null;
  }
  if (a.isenta) return null;
  const teto = Number(a.teto_ia_usd_mes ?? cfg.teto_ia_usd_mes);
  return { ...situacaoDoTeto(Number(gasto) || 0, teto), avisadoMes: a.teto_avisado_mes };
}

/** Marca que a empresa foi avisada do teto neste mês. true só para quem marcou primeiro (avisa uma vez). */
export async function marcarAvisoDeTeto(empresaId: string, mes: string): Promise<boolean> {
  const { data } = await supabaseAdmin()
    .from("assinaturas")
    .update({ teto_avisado_mes: mes })
    .eq("empresa_id", empresaId)
    .or(`teto_avisado_mes.is.null,teto_avisado_mes.neq.${mes}`)
    .select("empresa_id");
  return (data?.length ?? 0) > 0;
}

/** Preços dos planos (configuração de cobrança). Sem leitura, usa os padrões. */
export async function precosDosPlanos(): Promise<{ umModuloCentavos: number; completoCentavos: number }> {
  const { data } = await supabaseAdmin().from("cobranca_config").select("valor_mensal_centavos, valor_completo_centavos").eq("id", true).maybeSingle();
  return { umModuloCentavos: data?.valor_mensal_centavos ?? 14900, completoCentavos: data?.valor_completo_centavos ?? 19900 };
}
