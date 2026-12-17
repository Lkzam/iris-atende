"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirTela, exigirDono } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { temEnv } from "@/lib/env";
import { atualizarValor, cancelarAssinatura, criarAssinatura, criarCliente } from "@/lib/assinatura/asaas";
import { ehPlano } from "@/lib/acesso";
import { sincronizarPagamentos } from "@/lib/assinatura/servidor";

export interface EstadoAssinar {
  erro?: string;
}

const dadosCobranca = z.object({
  nome: z.string().trim().min(3, "Informe o nome de quem paga.").max(120),
  cpfCnpj: z
    .string()
    .transform((t) => t.replace(/\D/g, ""))
    .pipe(z.string().regex(/^(\d{11}|\d{14})$/, "CPF (11 números) ou CNPJ (14 números).")),
  email: z.email("E-mail inválido."),
  telefone: z
    .string()
    .transform((t) => t.replace(/\D/g, ""))
    .pipe(z.string().regex(/^(\d{10,11})?$/, "Telefone com DDD (10 ou 11 números).")),
});

/** Cria o cliente e a assinatura no Asaas (uma vez) e manda para a página de pagamento. */
export async function assinar(_: EstadoAssinar, form: FormData): Promise<EstadoAssinar> {
  const s = await exigirTela("/painel/assinatura");
  if (!temEnv("ASAAS_API_KEY")) return { erro: "A cobrança ainda não está ligada no servidor. Fale com o suporte." };
  const d = dadosCobranca.safeParse(Object.fromEntries(form));
  if (!d.success) return { erro: d.error.issues[0].message };

  const sb = supabaseAdmin();
  const { data: a } = await sb
    .from("assinaturas")
    .select("valor_mensal_centavos, asaas_customer_id, asaas_subscription_id")
    .eq("empresa_id", s.empresaId)
    .single();
  if (!a) return { erro: "Assinatura não encontrada. Fale com o suporte." };
  if (a.asaas_subscription_id) redirect("/painel/assinatura");

  try {
    const cliente =
      a.asaas_customer_id ??
      (await criarCliente({ nome: d.data.nome, cpfCnpj: d.data.cpfCnpj, email: d.data.email, telefone: d.data.telefone || undefined, empresaId: s.empresaId }));
    // Grava o cliente antes: se a assinatura falhar, a próxima tentativa não cria outro cliente no Asaas.
    await sb.from("assinaturas").update({ asaas_customer_id: cliente, atualizado_em: new Date().toISOString() }).eq("empresa_id", s.empresaId);
    const assinatura = await criarAssinatura({ cliente, valorReais: a.valor_mensal_centavos / 100, empresaId: s.empresaId });
    await sb
      .from("assinaturas")
      .update({ asaas_subscription_id: assinatura, atualizado_em: new Date().toISOString() })
      .eq("empresa_id", s.empresaId);
  } catch (e) {
    console.error("[assinatura] criar", e);
    const msg = e instanceof Error && /cpfCnpj|CPF|CNPJ/i.test(e.message) ? "O Asaas recusou o CPF/CNPJ. Confira os números." : "Não foi possível criar a cobrança agora. Tente de novo em alguns minutos.";
    return { erro: msg };
  }
  revalidatePath("/painel", "layout");
  redirect("/painel/assinatura?criada=1");
}

/** "Já paguei": confere no Asaas agora, sem esperar o webhook. */
export async function jaPaguei() {
  const s = await exigirTela("/painel/assinatura");
  let r: { novos: number } = { novos: 0 };
  try {
    r = await sincronizarPagamentos(s.empresaId);
  } catch (e) {
    console.error("[assinatura] sincronizar", e);
    redirect("/painel/assinatura?conferido=erro");
  }
  revalidatePath("/painel", "layout");
  redirect(`/painel/assinatura?conferido=${r.novos > 0 ? "ok" : "nada"}`);
}

/** O próprio cliente cancela a cobrança recorrente. Os dias já pagos continuam valendo até o fim. */
export async function cancelarMinhaAssinatura() {
  const s = await exigirDono(); // só o dono cancela
  const sb = supabaseAdmin();
  const { data: a } = await sb.from("assinaturas").select("asaas_subscription_id").eq("empresa_id", s.empresaId).single();
  if (!a?.asaas_subscription_id) redirect("/painel/assinatura");
  try {
    await cancelarAssinatura(a.asaas_subscription_id);
  } catch (e) {
    console.error("[assinatura] cancelar", e);
    redirect("/painel/assinatura?cancelada=erro");
  }
  await sb
    .from("assinaturas")
    .update({ asaas_subscription_id: null, atualizado_em: new Date().toISOString() })
    .eq("empresa_id", s.empresaId)
    .eq("asaas_subscription_id", a.asaas_subscription_id);
  revalidatePath("/painel", "layout");
  redirect("/painel/assinatura?cancelada=1");
}

/** Troca o plano (Serviços, Reservas, Completo): muda as telas e o valor da assinatura juntos. Só o dono. */
export async function trocarPlano(form: FormData) {
  const s = await exigirDono();
  const plano = form.get("plano");
  if (!ehPlano(plano)) redirect("/painel/assinatura?plano=erro");
  const sb = supabaseAdmin();
  const { data: valor, error } = await sb.rpc("definir_plano", { p_empresa: s.empresaId, p_plano: plano });
  if (error) {
    console.error("[assinatura] trocar plano", error);
    redirect("/painel/assinatura?plano=erro");
  }
  // Assinatura já criada no Asaas: as próximas cobranças (e a que está em aberto) passam a ter o valor novo.
  const { data: a } = await sb.from("assinaturas").select("asaas_subscription_id, isenta").eq("empresa_id", s.empresaId).single();
  let avisoAsaas = false;
  if (a?.asaas_subscription_id && !a.isenta && temEnv("ASAAS_API_KEY")) {
    try {
      await atualizarValor(a.asaas_subscription_id, Number(valor) / 100);
    } catch (e) {
      console.error("[assinatura] atualizar valor no Asaas", e);
      avisoAsaas = true;
    }
  }
  revalidatePath("/painel", "layout");
  redirect(`/painel/assinatura?plano=${avisoAsaas ? "asaas" : "ok"}`);
}
