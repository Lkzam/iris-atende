import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { assinar } from "@/lib/cripto";
import { exigirTela } from "@/lib/supabase/servidor";
import { urlAutorizacao } from "@/lib/google/calendario";
import { credenciaisApp, redirectUriGoogle } from "@/lib/google/conta";

export async function GET() {
  const sessao = await exigirTela("/painel/conexoes");
  // state assinado com a empresa e o usuário: o callback só aceita o que nós mesmos geramos (CSRF).
  const state = assinar({ empresaId: sessao.empresaId, usuarioId: sessao.usuarioId }, env("CHAVE_CRIPTOGRAFIA"));
  redirect(urlAutorizacao(credenciaisApp(), redirectUriGoogle(), state));
}
