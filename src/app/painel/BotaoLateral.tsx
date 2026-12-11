"use client";
import { useState } from "react";
import { Icone } from "./Icone";

/** Recolhe/expande a barra lateral. Guarda a escolha num cookie para o servidor já abrir do jeito certo. */
export function BotaoLateral({ recolhidaInicial }: { recolhidaInicial: boolean }) {
  const [recolhida, setRecolhida] = useState(recolhidaInicial);
  function alternar() {
    const nova = !recolhida;
    setRecolhida(nova);
    document.querySelector(".casca")?.setAttribute("data-lateral", nova ? "recolhida" : "aberta");
    document.cookie = `lateral=${nova ? "recolhida" : "aberta"}; path=/; max-age=31536000; samesite=lax`;
  }
  const rotulo = recolhida ? "Expandir menu" : "Recolher menu";
  return (
    <button type="button" className="botao-lateral" onClick={alternar} aria-label={rotulo} aria-expanded={!recolhida} title={rotulo}>
      <Icone nome={recolhida ? "expandir" : "recolher"} />
    </button>
  );
}
