import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseUsuario } from "@/lib/supabase/servidor";

/**
 * Destino do link de confirmação de e-mail. O Supabase confirma o e-mail e manda para cá com `code` (PKCE);
 * aqui a sessão é aberta e a pessoa segue para o cadastro da empresa. Aberto em outro navegador, o PKCE
 * falha (o verificador fica no cookie de quem criou a conta): manda para o login com um aviso.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const tipo = url.searchParams.get("type") as EmailOtpType | null;
  const sb = await supabaseUsuario();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && tipo) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type: tipo })).error;
  // Destino fixo (nada vindo da URL): evita redirecionamento aberto.
  return NextResponse.redirect(new URL(ok ? "/painel" : "/entrar?aviso=confirmar", url.origin));
}
