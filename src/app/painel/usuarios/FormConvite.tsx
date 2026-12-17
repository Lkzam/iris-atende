"use client";
import { useActionState } from "react";
import { convidar, type EstadoConvite } from "./acoes";
import { CaixasTelas } from "./CaixasTelas";
import type { Grupo } from "@/lib/acesso";

export function FormConvite({ grupos }: { grupos: Grupo[] }) {
  const [estado, acao, pendente] = useActionState<EstadoConvite, FormData>(convidar, {});
  return (
    <form action={acao} key={estado.mensagem ?? "convite"}>
      {estado.erro && <div className="aviso erro">{estado.erro}</div>}
      {estado.mensagem && <div className="aviso ok">{estado.mensagem}</div>}
      <label htmlFor="email">E-mail da pessoa</label>
      <div className="linha-form">
        <input id="email" name="email" type="email" autoComplete="off" placeholder="recepcao@exemplo.com" required />
        <button type="submit" disabled={pendente}>
          {pendente ? "Enviando..." : "Convidar"}
        </button>
      </div>
      <CaixasTelas id="convite" grupos={grupos} marcadas={["agenda", "conversas"]} />
    </form>
  );
}
