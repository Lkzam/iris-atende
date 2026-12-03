import "server-only";
import { env } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enviarTexto, type ConfigEvolution } from "@/lib/whatsapp/evolution";

export interface Canal {
  id: string;
  empresa_id: string;
  tipo: "evolution" | "simulador";
  instancia: string;
  status: string;
  numero: string | null;
}

export function configEvolution(): ConfigEvolution {
  return { url: env("EVOLUTION_URL"), apiKey: env("EVOLUTION_API_KEY") };
}

/** Envia pelo canal. O simulador não envia nada (a resposta só aparece no painel). */
export async function enviarPeloCanal(canal: Canal, telefone: string, texto: string): Promise<{ waMessageId: string | null }> {
  if (canal.tipo === "simulador") return { waMessageId: null };
  return enviarTexto(configEvolution(), canal.instancia, telefone, texto);
}

export async function canalAtivoDaEmpresa(empresaId: string): Promise<Canal | null> {
  const { data } = await supabaseAdmin()
    .from("canais")
    .select("id, empresa_id, tipo, instancia, status, numero")
    .eq("empresa_id", empresaId)
    .eq("tipo", "evolution")
    .eq("ativo", true)
    .eq("status", "conectado")
    .limit(1)
    .maybeSingle();
  return (data as Canal | null) ?? null;
}
