import "server-only";
import { env, temEnv } from "@/lib/env";
import { cifrar, decifrar } from "@/lib/cripto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { renovarAcesso, type CredenciaisApp } from "./calendario";

export function credenciaisApp(): CredenciaisApp {
  return { clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET") };
}

export function redirectUriGoogle(): string {
  return `${env("APP_URL").replace(/\/$/, "")}/api/google/callback`;
}

export interface ContaGoogle {
  accessToken: string;
  calendarioPadrao: string;
}

/** Token válido da empresa (renova se estiver perto de expirar). null = empresa sem Google conectado. */
export async function contaGoogleDaEmpresa(empresaId: string): Promise<ContaGoogle | null> {
  if (!temEnv("GOOGLE_CLIENT_ID")) return null;
  const sb = supabaseAdmin();
  const { data } = await sb.from("integracoes_google").select("*").eq("empresa_id", empresaId).maybeSingle();
  if (!data) return null;
  const chave = env("CHAVE_CRIPTOGRAFIA");

  const validoAte = data.expira_em ? new Date(data.expira_em).getTime() : 0;
  if (data.access_token_cifrado && validoAte - Date.now() > 60_000) {
    return { accessToken: decifrar(data.access_token_cifrado, chave), calendarioPadrao: data.calendario_padrao };
  }

  const novo = await renovarAcesso(credenciaisApp(), decifrar(data.refresh_token_cifrado, chave));
  await sb
    .from("integracoes_google")
    .update({
      access_token_cifrado: cifrar(novo.access_token, chave),
      expira_em: new Date(Date.now() + novo.expires_in * 1000).toISOString(),
      ...(novo.refresh_token ? { refresh_token_cifrado: cifrar(novo.refresh_token, chave) } : {}),
    })
    .eq("empresa_id", empresaId);
  return { accessToken: novo.access_token, calendarioPadrao: data.calendario_padrao };
}
