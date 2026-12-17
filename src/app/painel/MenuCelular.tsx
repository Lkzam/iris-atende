"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icone, type NomeIcone } from "./Icone";
import { podeAbrir, type Acesso } from "@/lib/acesso";

// Celular: o menu lateral vira uma gaveta que abre por cima do conteúdo. O estado fica em `data-menu` na .casca
// (o CSS desliza a gaveta) e qualquer botão abre/fecha disparando o evento "menu-celular".
const EVENTO = "menu-celular";

function definir(aberto: boolean) {
  document.querySelector(".casca")?.setAttribute("data-menu", aberto ? "aberto" : "fechado");
  document.documentElement.classList.toggle("sem-rolagem", aberto);
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: aberto }));
}

function useMenuAberto() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const ouvir = (e: Event) => setAberto((e as CustomEvent<boolean>).detail);
    window.addEventListener(EVENTO, ouvir);
    return () => window.removeEventListener(EVENTO, ouvir);
  }, []);
  return aberto;
}

/** Botão ☰ da barra de cima + véu escuro atrás da gaveta. Fecha ao trocar de página, no véu e no Esc. */
export function BotaoMenuCelular() {
  const aberto = useMenuAberto();
  const caminho = usePathname();
  useEffect(() => definir(false), [caminho]);
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && definir(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aberto]);
  return (
    <>
      <button
        type="button"
        className="botao-menu-celular"
        onClick={() => definir(!aberto)}
        aria-label={aberto ? "Fechar menu" : "Abrir menu"}
        aria-expanded={aberto}
        aria-controls="menu-painel"
      >
        <Icone nome={aberto ? "fechar" : "menu"} />
      </button>
      <div className="veu-menu" aria-hidden="true" onClick={() => definir(false)} />
    </>
  );
}

/** X dentro da gaveta (só aparece no celular). */
export function FecharMenuCelular() {
  return (
    <button type="button" className="fechar-menu-celular" onClick={() => definir(false)} aria-label="Fechar menu">
      <Icone nome="fechar" />
    </button>
  );
}

const ABAS: { href: string; nome: string; icone: NomeIcone }[] = [
  { href: "/painel", nome: "Início", icone: "inicio" },
  { href: "/painel/conversas", nome: "Conversas", icone: "conversas" },
  { href: "/painel/agenda", nome: "Agenda", icone: "agenda" },
  { href: "/painel/alertas", nome: "Alertas", icone: "alertas" },
];

/** Barra fixa embaixo (alcance do polegar) com as telas do dia a dia e o botão do menu completo. */
export function AbasCelular({ alertas = 0, acesso }: { alertas?: number; acesso: Acesso }) {
  const caminho = usePathname();
  const aberto = useMenuAberto();
  const ativo = (href: string) => caminho === href || (href !== "/painel" && caminho.startsWith(`${href}/`));
  return (
    <nav className="abas-celular" aria-label="Atalhos">
      {ABAS.filter((a) => podeAbrir(acesso, a.href)).map((a) => (
        <Link key={a.href} href={a.href} aria-current={ativo(a.href) ? "page" : undefined}>
          <span className="abas-icone">
            <Icone nome={a.icone} />
            {a.href === "/painel/alertas" && alertas > 0 && <span className="contador">{alertas > 99 ? "99+" : alertas}</span>}
          </span>
          {a.nome}
        </Link>
      ))}
      <button type="button" onClick={() => definir(!aberto)} aria-expanded={aberto} aria-controls="menu-painel">
        <span className="abas-icone">
          <Icone nome="menu" />
        </span>
        Menu
      </button>
    </nav>
  );
}
