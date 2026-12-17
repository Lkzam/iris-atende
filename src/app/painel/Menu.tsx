"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icone, type NomeIcone } from "./Icone";
import { podeAbrir, type Acesso } from "@/lib/acesso";

type Item = { href: string; nome: string; icone: NomeIcone };

const GRUPOS: { titulo: string; itens: Item[] }[] = [
  {
    titulo: "Dia a dia",
    itens: [
      { href: "/painel", nome: "Início", icone: "inicio" },
      { href: "/painel/alertas", nome: "Alertas", icone: "alertas" },
      { href: "/painel/conversas", nome: "Conversas", icone: "conversas" },
      { href: "/painel/agenda", nome: "Agenda", icone: "agenda" },
      { href: "/painel/relatorio", nome: "Relatório do mês", icone: "relatorio" },
    ],
  },
  {
    titulo: "Atendimento",
    itens: [
      { href: "/painel/servicos", nome: "Serviços", icone: "servicos" },
      { href: "/painel/profissionais", nome: "Profissionais e horários", icone: "profissionais" },
      { href: "/painel/ia", nome: "Comportamento da IA", icone: "ia" },
      { href: "/painel/simulador", nome: "Testar a IA", icone: "simulador" },
    ],
  },
  {
    titulo: "Reservas",
    itens: [
      { href: "/painel/quartos", nome: "Quartos (pousada)", icone: "quartos" },
      { href: "/painel/reservas", nome: "Reservas de quarto", icone: "reservas" },
      { href: "/painel/mesas", nome: "Mesas (restaurante)", icone: "mesas" },
      { href: "/painel/reservas-mesa", nome: "Reservas de mesa", icone: "reservas" },
    ],
  },
  {
    titulo: "Conta",
    itens: [
      { href: "/painel/conexoes", nome: "WhatsApp e Google", icone: "conexoes" },
      { href: "/painel/empresa", nome: "Dados da empresa", icone: "empresa" },
      { href: "/painel/usuarios", nome: "Usuários", icone: "usuarios" },
      { href: "/painel/assinatura", nome: "Assinatura", icone: "assinatura" },
    ],
  },
  {
    titulo: "Ajuda",
    itens: [{ href: "/painel/ajuda", nome: "Como usar o painel", icone: "ajuda" }],
  },
];

/** Menu lateral: só as telas do plano e liberadas para o usuário; marca a página atual (aria-current). */
export function Menu({ alertas = 0, acesso }: { alertas?: number; acesso: Acesso }) {
  const caminho = usePathname();
  // "/painel/reservas" não pode acender junto com "/painel/reservas-mesa": compara o caminho inteiro ou uma subpágina.
  const ativo = (href: string) => caminho === href || (href !== "/painel" && caminho.startsWith(`${href}/`));
  return (
    <>
      {GRUPOS.map((g) => ({ ...g, itens: g.itens.filter((m) => podeAbrir(acesso, m.href)) }))
        .filter((g) => g.itens.length > 0)
        .map((g) => (
        <div className="grupo-menu" key={g.titulo}>
          <span className="titulo-grupo">{g.titulo}</span>
          {g.itens.map((m) => (
            <Link key={m.href} href={m.href} title={m.nome} aria-current={ativo(m.href) ? "page" : undefined}>
              <Icone nome={m.icone} />
              <span className="rotulo">{m.nome}</span>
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
