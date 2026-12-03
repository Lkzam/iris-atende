import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let cliente: SupabaseClient | null = null;

/**
 * Cliente com service_role: IGNORA o RLS. Só para o servidor (webhook, worker, integrações).
 * Toda consulta feita com ele precisa filtrar por empresa_id explicitamente.
 */
export function supabaseAdmin(): SupabaseClient {
  cliente ??= createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cliente;
}
