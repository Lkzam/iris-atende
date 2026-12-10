import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";

/** Cliente do usuário logado (RLS ligada). Use em Server Components e Server Actions. */
export async function supabaseUsuario() {
  const loja = await cookies();
  return createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    cookies: {
      getAll: () => loja.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) loja.set(name, value, options);
        } catch {
          // Em Server Component não dá para gravar cookie; o proxy renova a sessão.
        }
      },
    },
  });
}

export interface Sessao {
  usuarioId: string;
  email: string | null;
  empresaId: string | null;
  empresaNome: string | null;
  /** dono: tudo, inclusive usuários e assinatura. atendente: o dia a dia. */
  papel: "dono" | "atendente" | null;
}

/** Usuário logado + a empresa dele. Redireciona para o login se não houver sessão. */
export async function exigirSessao(): Promise<Sessao> {
  const sb = await supabaseUsuario();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/entrar");
  const { data: membro } = await sb
    .from("membros")
    .select("empresa_id, papel, empresas(nome)")
    .eq("usuario_id", data.user.id)
    .order("criado_em")
    .limit(1)
    .maybeSingle();
  const empresa = membro?.empresas as unknown as { nome: string } | null;
  return {
    usuarioId: data.user.id,
    email: data.user.email ?? null,
    empresaId: membro?.empresa_id ?? null,
    empresaNome: empresa?.nome ?? null,
    papel: (membro?.papel as Sessao["papel"]) ?? null,
  };
}

/** Igual a exigirSessao, mas exige que a empresa já exista (senão manda para o cadastro). */
export async function exigirEmpresa(): Promise<Sessao & { empresaId: string; empresaNome: string }> {
  const s = await exigirSessao();
  if (!s.empresaId) redirect("/cadastro/empresa");
  return s as Sessao & { empresaId: string; empresaNome: string };
}

/** Só o dono da empresa (convidar/remover usuários, cancelar assinatura). Atendente volta para o início. */
export async function exigirDono(): Promise<Sessao & { empresaId: string; empresaNome: string }> {
  const s = await exigirEmpresa();
  if (s.papel !== "dono") redirect("/painel");
  return s;
}
