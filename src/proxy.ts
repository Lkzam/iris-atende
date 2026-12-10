import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Renova a sessão do Supabase a cada navegação no painel e manda para o login quem não está logado.
export async function proxy(request: NextRequest) {
  let resposta = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !chave) {
    // NEXT_PUBLIC_* entram no código na hora do build: cadastrar depois exige um novo deploy.
    console.error("[config] NEXT_PUBLIC_SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_ANON_KEY ausente no build. Cadastre e faça Redeploy.");
    return new NextResponse("Configuração incompleta: faltam as variáveis do Supabase neste deploy.", { status: 500 });
  }
  const sb = createServerClient(url, chave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        for (const { name, value } of lista) request.cookies.set(name, value);
        resposta = NextResponse.next({ request });
        for (const { name, value, options } of lista) resposta.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await sb.auth.getUser();
  if (!data.user && /^\/(painel|admin|equipe)/.test(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL("/entrar", request.url));
  }
  return resposta;
}

export const config = {
  matcher: ["/painel/:path*", "/admin/:path*", "/equipe/:path*", "/cadastro/:path*", "/nova-senha", "/api/google/:path*"],
};
