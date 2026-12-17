"use server";

import { DateTime } from "luxon";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { periodoTexto } from "@/lib/atendimento/formatos";

// Fechamento de dias inteiros de uma parte do negócio (pousada ou restaurante), gravado em `bloqueios` sem profissional.
const VOLTAR: Record<string, string> = { quartos: "/painel/quartos", mesas: "/painel/mesas" };

function atualizarTelas() {
  for (const p of ["/painel/quartos", "/painel/mesas", "/painel/reservas", "/painel/reservas-mesa", "/painel/profissionais"]) revalidatePath(p);
}

export async function adicionarFechamento(form: FormData) {
  const s = await exigirTela("/painel/quartos");
  const d = z
    .object({
      area: z.enum(["quartos", "mesas"]),
      de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      motivo: z.string().trim().max(120).optional(),
    })
    .parse(Object.fromEntries(form));
  const voltar = VOLTAR[d.area];
  if (d.ate < d.de) redirect(`${voltar}?aviso=fechamento_datas`);
  const sb = await supabaseUsuario();
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const inicio = DateTime.fromISO(d.de, { zone: fuso }).startOf("day");
  const fim = DateTime.fromISO(d.ate, { zone: fuso }).plus({ days: 1 }).startOf("day"); // o último dia fica fechado inteiro
  const { error } = await sb.from("bloqueios").insert({
    empresa_id: s.empresaId,
    profissional_id: null,
    area: d.area,
    periodo: periodoTexto(inicio.toJSDate(), fim.toJSDate()),
    motivo: d.motivo || null,
  });
  if (error) throw error;
  atualizarTelas();
  redirect(`${voltar}?aviso=fechamento`);
}

export async function removerFechamento(form: FormData) {
  const s = await exigirTela("/painel/quartos");
  const id = z.uuid().parse(form.get("id"));
  const voltar = VOLTAR[String(form.get("area"))] ?? "/painel/quartos";
  const sb = await supabaseUsuario();
  const { error } = await sb.from("bloqueios").delete().eq("empresa_id", s.empresaId).eq("id", id).is("profissional_id", null);
  if (error) throw error;
  atualizarTelas();
  redirect(`${voltar}?aviso=fechamento_removido`);
}
