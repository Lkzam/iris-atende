import Link from "next/link";
import { exigirEmpresa } from "@/lib/supabase/servidor";
import { sair } from "@/app/entrar/acoes";
import { Marca } from "@/app/Marca";
import { Menu } from "./Menu";

export default async function LayoutPainel({ children }: { children: React.ReactNode }) {
  const sessao = await exigirEmpresa();
  return (
    <div className="casca">
      <nav className="lateral" aria-label="Menu do painel">
        <div className="topo-lateral">
          <Marca />
          <div className="empresa">{sessao.empresaNome}</div>
        </div>
        <Link href="/equipe" className="botao atalho-equipe" target="_blank">
          Tela da equipe ↗
        </Link>
        <Menu />
        <form action={sair} className="sair">
          <button type="submit" className="fantasma">
            Sair
          </button>
        </form>
      </nav>
      <main className="conteudo">{children}</main>
    </div>
  );
}
