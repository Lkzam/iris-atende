"use server";
import { revalidatePath } from "next/cache";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";

export type EstadoIa = { semWhatsapp?: boolean };

/** Liga/desliga a IA. Ligar exige o WhatsApp da empresa conectado: sem ele a IA não teria por onde responder. */
export async function alternarIa(_: EstadoIa, form: FormData): Promise<EstadoIa> {
  const s = await exigirTela("/painel/ia");
  const sb = await supabaseUsuario();
  const ligar = form.get("ativa") === "true";
  if (ligar) {
    const { data: canais } = await sb
      .from("canais")
      .select("status")
      .eq("empresa_id", s.empresaId)
      .eq("tipo", "evolution")
      .eq("ativo", true);
    if (!(canais ?? []).some((c) => c.status === "conectado")) return { semWhatsapp: true };
  }
  const { error } = await sb.from("config_ia").update({ ia_ativa: ligar }).eq("empresa_id", s.empresaId);
  if (error) throw error;
  revalidatePath("/painel", "layout");
  return {};
}
