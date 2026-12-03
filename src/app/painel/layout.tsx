import Link from "next/link";
import { exigirEmpresa } from "@/lib/supabase/servidor";
import { sair } from "@/app/entrar/acoes";

const MENU = [
  { href: "/painel", nome: "Início" },
  { href: "/painel/conversas", nome: "Conversas" },
  { href: "/painel/agenda", nome: "Agenda" },
  { href: "/painel/servicos", nome: "Serviços" },
  { href: "/painel/profissionais", nome: "Profissionais e horários" },
  { href: "/painel/fluxo", nome: "Mapa do atendimento" },
  { href: "/painel/ia", nome: "Comportamento da IA" },
  { href: "/painel/simulador", nome: "Testar a IA" },
  { href: "/painel/conexoes", nome: "WhatsApp e Google" },
  { href: "/painel/empresa", nome: "Dados da empresa" },
];

export default async function LayoutPainel({ children }: { children: React.ReactNode }) {
  const sessao = await exigirEmpresa();
  return (
    <div className="casca">
      <nav className="lateral">
        <div className="marca">Iris Atende</div>
        <div className="empresa">{sessao.empresaNome}</div>
        {MENU.map((m) => (
          <Link key={m.href} href={m.href}>
            {m.nome}
          </Link>
        ))}
        <form action={sair}>
          <button type="submit" className="secundario" style={{ width: "100%" }}>
            Sair
          </button>
        </form>
      </nav>
      <main className="conteudo">{children}</main>
    </div>
  );
}
