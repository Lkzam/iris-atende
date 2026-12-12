"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icone, type NomeIcone } from "./Icone";

type Item = { href: string; nome: string; icone: NomeIcone; soDono?: boolean; soHospedagem?: boolean; soRestaurante?: boolean };

const GRUPOS: { titulo: string; itens: Item[] }[] = [
  {
    titulo: "Dia a dia",
    itens: [
      { href: "/painel", nome: "Início", icone: "inicio" },
      { href: "/painel/alertas", nome: "Alertas", icone: "alertas" },
      { href: "/painel/conversas", nome: "Conversas", icone: "conversas" },
      { href: "/painel/agenda", nome: "Agenda", icone: "agenda" },
      { href: "/painel/reservas", nome: "Reservas", icone: "reservas", soHospedagem: true },
      { href: "/painel/reservas-mesa", nome: "Reservas de mesa", icone: "reservas", soRestaurante: true },
      { href: "/painel/relatorio", nome: "Relatório do mês", icone: "relatorio" },
    ],
  },
  {
    titulo: "Atendimento",
    itens: [
      { href: "/painel/quartos", nome: "Quartos", icone: "quartos", soHospedagem: true },
      { href: "/painel/mesas", nome: "Mesas", icone: "mesas", soRestaurante: true },
      { href: "/painel/servicos", nome: "Serviços", icone: "servicos" },
      { href: "/painel/profissionais", nome: "Profissionais e horários", icone: "profissionais" },
      { href: "/painel/fluxo", nome: "Mapa do atendimento", icone: "fluxo" },
      { href: "/painel/ia", nome: "Comportamento da IA", icone: "ia" },
      { href: "/painel/simulador", nome: "Testar a IA", icone: "simulador" },
    ],
  },
  {
    titulo: "Conta",
    itens: [
      { href: "/painel/conexoes", nome: "WhatsApp e Google", icone: "conexoes" },
      { href: "/painel/empresa", nome: "Dados da empresa", icone: "empresa" },
      { href: "/painel/usuarios", nome: "Usuários", icone: "usuarios", soDono: true },
      { href: "/painel/assinatura", nome: "Assinatura", icone: "assinatura" },
    ],
  },
  {
    titulo: "Ajuda",
    itens: [{ href: "/painel/ajuda", nome: "Como usar o painel", icone: "ajuda" }],
  },
];

/** Menu lateral: marca a página atual (aria-current) para a pessoa saber onde está. */
export function Menu({
  alertas = 0,
  dono = false,
  hospedagem = false,
  restaurante = false,
}: {
  alertas?: number;
  dono?: boolean;
  hospedagem?: boolean;
  restaurante?: boolean;
}) {
  const caminho = usePathname();
  const ativo = (href: string) => (href === "/painel" ? caminho === href : caminho.startsWith(href));
  return (
    <>
      {GRUPOS.map((g) => (
        <div className="grupo-menu" key={g.titulo}>
          <span className="titulo-grupo">{g.titulo}</span>
          {g.itens.filter((m) => (dono || !m.soDono) && (hospedagem || !m.soHospedagem) && (restaurante || !m.soRestaurante)).map((m) => (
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
