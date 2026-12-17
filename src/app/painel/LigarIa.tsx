"use client";
import Link from "next/link";
import { useActionState } from "react";
import { alternarIa, type EstadoIa } from "./acoes-ia";

/** Liga/desliga a IA (Início e Comportamento da IA). Sem WhatsApp conectado, avisa e leva para Conexões. */
export function LigarIa({ ativa }: { ativa: boolean }) {
  const [estado, acao, pendente] = useActionState<EstadoIa, FormData>(alternarIa, {});
  return (
    <section className={`aviso ${ativa ? "ok" : ""}`}>
      <form action={acao} className="linha" style={{ alignItems: "center" }}>
        <div>
          {ativa ? (
            <strong>A IA está respondendo os clientes no WhatsApp.</strong>
          ) : (
            <>
              <strong>A IA está desligada.</strong> Teste no <Link href="/painel/simulador">simulador</Link> e ligue quando estiver bom.
            </>
          )}
        </div>
        <input type="hidden" name="ativa" value={String(!ativa)} />
        <div className="estreito">
          <button type="submit" className={ativa ? "perigo" : ""} disabled={pendente}>
            {pendente ? "Salvando…" : ativa ? "Desligar IA" : "Ligar IA"}
          </button>
        </div>
      </form>
      {estado.semWhatsapp && !ativa && (
        <div className="aviso erro" role="alert" style={{ margin: "12px 0 0" }}>
          <strong>O WhatsApp da empresa não está conectado.</strong> Sem ele a IA não tem por onde responder os clientes.{" "}
          <Link href="/painel/conexoes" className="botao" style={{ marginTop: 8 }}>
            Conectar o WhatsApp
          </Link>
        </div>
      )}
    </section>
  );
}
