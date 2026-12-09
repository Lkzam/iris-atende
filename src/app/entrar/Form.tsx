"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { criarConta, entrar, type EstadoForm } from "./acoes";
import { Marca } from "@/app/Marca";

export function FormEntrar({ aviso }: { aviso?: string }) {
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [estado, acao, pendente] = useActionState<EstadoForm, FormData>(modo === "entrar" ? entrar : criarConta, {});

  return (
    <main className="centro">
      <div>
        <div className="cartao">
          <Marca />
          <h1>{modo === "entrar" ? "Entrar no painel" : "Criar sua conta"}</h1>
          <p className="sutil">A IA atende seus clientes no WhatsApp e marca os horários na sua agenda.</p>
          {aviso && !estado.erro && !estado.mensagem && <div className="aviso">{aviso}</div>}
          {estado.erro && <div className="aviso erro">{estado.erro}</div>}
          {estado.mensagem && <div className="aviso ok">{estado.mensagem}</div>}
          <form action={acao}>
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
            <label htmlFor="senha">Senha</label>
            <input
              id="senha"
              name="senha"
              type="password"
              autoComplete={modo === "entrar" ? "current-password" : "new-password"}
              minLength={8}
              required
            />
            <button type="submit" disabled={pendente} style={{ width: "100%", marginTop: 20 }}>
              {pendente ? "Aguarde..." : modo === "entrar" ? "Entrar" : "Criar conta"}
            </button>
            <p className="sutil" style={{ marginTop: 14, textAlign: "center" }}>
              {modo === "entrar" ? "Ainda não tem conta? " : "Já tem conta? "}
              <button type="button" className="link" onClick={() => setModo(modo === "entrar" ? "criar" : "entrar")}>
                {modo === "entrar" ? "Criar conta" : "Entrar"}
              </button>
            </p>
          </form>
        </div>
        <p className="sutil rodape-centro">
          <Link href="/privacidade">Política de privacidade</Link> · <Link href="/termos">Termos de uso</Link>
        </p>
      </div>
    </main>
  );
}
