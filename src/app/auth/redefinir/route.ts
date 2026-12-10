import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseUsuario } from "@/lib/supabase/servidor";

const TIPOS: EmailOtpType[] = ["recovery", "invite"];

/**
 * Destino dos links "Esqueci minha senha" e "convite da equipe". Abre a sessão e manda para /nova-senha.
 * Aceita `code` (PKCE, mesmo navegador) e `token_hash` (link próprio do convite ou modelo de e-mail do Supabase,
 * que funciona em qualquer aparelho). Destino fixo: nada da URL decide para onde vai.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const tipo = url.searchParams.get("type") as EmailOtpType | null;
  const sb = await supabaseUsuario();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && tipo && TIPOS.includes(tipo)) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type: tipo })).error;
  return NextResponse.redirect(new URL(ok ? "/nova-senha" : "/entrar?aviso=link", url.origin));
}
