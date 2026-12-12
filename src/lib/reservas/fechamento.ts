import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lerPeriodo, periodoTexto } from "@/lib/atendimento/formatos";
import { areasQueFecham } from "@/lib/fechamentos";

/** Períodos em que a pousada está fechada (bloqueio 'tudo' ou 'quartos') entre as duas datas. */
export async function fechamentosDaPousada(sb: SupabaseClient, empresa: string, de: string, ate: string, fuso: string) {
  const faixa = periodoTexto(DateTime.fromISO(de, { zone: fuso }).toJSDate(), DateTime.fromISO(ate, { zone: fuso }).toJSDate());
  const { data, error } = await sb
    .from("bloqueios")
    .select("periodo, motivo")
    .eq("empresa_id", empresa)
    .is("profissional_id", null)
    .in("area", areasQueFecham("quartos"))
    .overlaps("periodo", faixa);
  if (error) throw error;
  return (data ?? []).map((b) => ({ ...lerPeriodo(b.periodo as string), motivo: (b.motivo as string | null) ?? null }));
}
