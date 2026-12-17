"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Põe o número de alertas abertos na aba do navegador, ex.: "(2) Agenda · Iris Atende". Segue as trocas de título do Next.
 *  A cada minuto relê o painel (faixa e contador), menos com a aba escondida ou com alguém digitando num campo. */
export function TituloAlertas({ total }: { total: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      const digitando = document.activeElement?.matches("input, textarea, select, [contenteditable]");
      if (document.visibilityState === "visible" && !digitando) router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    const prefixo = /^\(\d+\+?\) /;
    const aplicar = () => {
      const limpo = document.title.replace(prefixo, "");
      const novo = total > 0 ? `(${total > 99 ? "99+" : total}) ${limpo}` : limpo;
      if (document.title !== novo) document.title = novo;
    };
    aplicar();
    const titulo = document.querySelector("title");
    const obs = new MutationObserver(aplicar);
    if (titulo) obs.observe(titulo, { childList: true, characterData: true, subtree: true });
    return () => {
      obs.disconnect();
      document.title = document.title.replace(prefixo, "");
    };
  }, [total]);
  return null;
}
