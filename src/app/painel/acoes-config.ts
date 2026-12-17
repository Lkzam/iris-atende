"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { ehPasso, lerCampos, PASSOS } from "@/lib/configuracao/campos";

// Blocos que aparecem fora de Comportamento da IA (Dados da empresa: pagamento; IA: lembrete).
const BLOCOS_SOLTOS = new Set(["pagamento", "lembrete"]);
const TELAS = new Set(["/painel/empresa", "/painel/ia"]);

export async function salvarBloco(form: FormData) {
  const id = form.get("passo");
  if (!ehPasso(id) || !BLOCOS_SOLTOS.has(id)) throw new Error("Bloco inválido.");
  const s = await exigirTela(id === "pagamento" ? "/painel/empresa" : "/painel/ia");
  const dados = lerCampos(PASSOS[id], form);
  const sb = await supabaseUsuario();
  const { error } = await sb.from("config_ia").update(dados).eq("empresa_id", s.empresaId);
  if (error) throw error;
  revalidatePath("/painel", "layout");
  const voltar = String(form.get("voltar"));
  redirect(`${TELAS.has(voltar) ? voltar : "/painel"}?salvo=${id}#bloco-${id}`);
}
