import { exigirEmpresa } from "@/lib/supabase/servidor";
import { ConteudoAjuda } from "./Conteudo";

export const metadata = { title: "Como usar o painel · Iris Atende" };

export default async function Ajuda() {
  await exigirEmpresa();
  return <ConteudoAjuda />;
}
