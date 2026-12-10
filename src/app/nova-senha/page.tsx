import { redirect } from "next/navigation";
import { supabaseUsuario } from "@/lib/supabase/servidor";
import { FormNovaSenha } from "./Form";

export const metadata = { title: "Criar senha · Iris Atende" };

/** Só chega aqui quem abriu o link do e-mail (a rota /auth/redefinir abriu a sessão). */
export default async function NovaSenha() {
  const sb = await supabaseUsuario();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/entrar?aviso=link");
  return <FormNovaSenha email={data.user.email ?? ""} />;
}
