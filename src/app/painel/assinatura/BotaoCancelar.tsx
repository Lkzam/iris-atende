"use client";
import { cancelarMinhaAssinatura } from "./acoes";

/** Cancelar pede confirmação: quem clica por engano perde a renovação automática. */
export function BotaoCancelar({ ate }: { ate: string }) {
  return (
    <form
      action={cancelarMinhaAssinatura}
      onSubmit={(e) => {
        if (!confirm(`Cancelar a assinatura? Nada mais será cobrado. A IA continua atendendo até ${ate}; depois disso ela pausa.`)) e.preventDefault();
      }}
    >
      <button type="submit" className="fantasma">
        Cancelar assinatura
      </button>
    </form>
  );
}
