"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const GRUPOS = [
  {
    titulo: "Dia a dia",
    itens: [
      { href: "/painel", nome: "Início" },
      { href: "/painel/alertas", nome: "Alertas" },
      { href: "/painel/conversas", nome: "Conversas" },
      { href: "/painel/agenda", nome: "Agenda" },
      { href: "/painel/relatorio", nome: "Relatório do mês" },
    ],
  },
  {
    titulo: "Atendimento",
    itens: [
      { href: "/painel/servicos", nome: "Serviços" },
      { href: "/painel/profissionais", nome: "Profissionais e horários" },
      { href: "/painel/fluxo", nome: "Mapa do atendimento" },
      { href: "/painel/ia", nome: "Comportamento da IA" },
      { href: "/painel/simulador", nome: "Testar a IA" },
    ],
  },
  {
    titulo: "Conta",
    itens: [
      { href: "/painel/conexoes", nome: "WhatsApp e Google" },
      { href: "/painel/empresa", nome: "Dados da empresa" },
      { href: "/painel/usuarios", nome: "Usuários", soDono: true },
      { href: "/painel/assinatura", nome: "Assinatura" },
    ],
  },
];

/** Menu lateral: marca a página atual (aria-current) para a pessoa saber onde está. */
export function Menu({ alertas = 0, dono = false }: { alertas?: number; dono?: boolean }) {
  const caminho = usePathname();
  const ativo = (href: string) => (href === "/painel" ? caminho === href : caminho.startsWith(href));
  return (
    <>
      {GRUPOS.map((g) => (
        <div className="grupo-menu" key={g.titulo}>
          <span className="titulo-grupo">{g.titulo}</span>
          {g.itens.filter((m) => dono || !("soDono" in m)).map((m) => (
            <Link key={m.href} href={m.href} aria-current={ativo(m.href) ? "page" : undefined}>
              {m.nome}
              {m.href === "/painel/alertas" && alertas > 0 && (
                <span className="contador" aria-label={`${alertas} abertos`}>
                  {alertas > 99 ? "99+" : alertas}
                </span>
              )}
            </Link>
          ))}
        </div>
      ))}
    </>
  );
}
