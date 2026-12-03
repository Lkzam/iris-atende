import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { cifrar, verificarAssinatura } from "@/lib/cripto";
import { exigirSessao } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { emailDaConta, trocarCodigo } from "@/lib/google/calendario";
import { credenciaisApp, redirectUriGoogle } from "@/lib/google/conta";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const sessao = await exigirSessao();
  const chave = env("CHAVE_CRIPTOGRAFIA");
  const state = verificarAssinatura<{ empresaId: string; usuarioId: string }>(url.searchParams.get("state") ?? "", chave);
  const codigo = url.searchParams.get("code");
  if (!state || state.usuarioId !== sessao.usuarioId || !codigo || state.empresaId !== sessao.empresaId) {
    redirect("/painel/conexoes?google=erro");
  }

  const tokens = await trocarCodigo(credenciaisApp(), codigo, redirectUriGoogle());
  if (!tokens.refresh_token) redirect("/painel/conexoes?google=sem_refresh");
  const email = await emailDaConta(tokens.access_token).catch(() => null);

  const { error } = await supabaseAdmin()
    .from("integracoes_google")
    .upsert({
      empresa_id: state.empresaId,
      email,
      refresh_token_cifrado: cifrar(tokens.refresh_token, chave),
      access_token_cifrado: cifrar(tokens.access_token, chave),
      expira_em: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      conectado_em: new Date().toISOString(),
    });
  if (error) throw error;
  redirect("/painel/conexoes?google=ok");
}
