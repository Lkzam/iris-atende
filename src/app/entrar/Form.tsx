"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { criarConta, entrar, pedirNovaSenha, type EstadoForm } from "./acoes";
import { Marca } from "@/app/Marca";

export function FormEntrar({ aviso, criar = false }: { aviso?: string; criar?: boolean }) {
  const [modo, setModo] = useState<"entrar" | "criar" | "esqueci">(criar ? "criar" : "entrar");
  const [estado, acao, pendente] = useActionState<EstadoForm, FormData>(
    modo === "entrar" ? entrar : modo === "criar" ? criarConta : pedirNovaSenha,
    {},
  );
  const titulo = { entrar: "Entrar no painel", criar: "Criar sua conta", esqueci: "Esqueci minha senha" }[modo];
  const botao = { entrar: "Entrar", criar: "Criar conta", esqueci: "Enviar link" }[modo];

  return (
    <main className="centro">
      <div>
        <div className="cartao">
          <Marca />
          <h1>{titulo}</h1>
          <p className="sutil">
            {modo === "esqueci"
              ? "Informe o e-mail da conta. Enviamos um link para você criar uma senha nova."
              : "A IA atende seus clientes no WhatsApp e marca os horários na sua agenda."}
          </p>
          {aviso && !estado.erro && !estado.mensagem && <div className="aviso">{aviso}</div>}
          {estado.erro && <div className="aviso erro">{estado.erro}</div>}
          {estado.mensagem && <div className="aviso ok">{estado.mensagem}</div>}
          <form action={acao}>
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
            {modo !== "esqueci" && (
              <>
                <label htmlFor="senha">Senha</label>
                <input
                  id="senha"
                  name="senha"
                  type="password"
                  autoComplete={modo === "entrar" ? "current-password" : "new-password"}
                  minLength={8}
                  required
                />
              </>
            )}
            <button type="submit" disabled={pendente} style={{ width: "100%", marginTop: 20 }}>
              {pendente ? "Aguarde..." : botao}
            </button>
            {modo === "entrar" && (
              <p className="sutil" style={{ marginTop: 14, textAlign: "center" }}>
                <button type="button" className="link" onClick={() => setModo("esqueci")}>
                  Esqueci minha senha
                </button>
              </p>
            )}
            <p className="sutil" style={{ marginTop: 14, textAlign: "center" }}>
              {modo === "entrar" ? "Ainda não tem conta? " : modo === "criar" ? "Já tem conta? " : "Lembrou a senha? "}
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
