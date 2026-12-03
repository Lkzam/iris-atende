"use client";
import { useActionState, useState } from "react";
import { criarConta, entrar, type EstadoForm } from "./acoes";

export default function Entrar() {
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [estado, acao, pendente] = useActionState<EstadoForm, FormData>(modo === "entrar" ? entrar : criarConta, {});

  return (
    <main className="centro">
      <div className="cartao">
        <h1>Iris Atende</h1>
        <p className="sutil">Atendimento e agendamento automático pelo WhatsApp.</p>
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
          <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
            <button type="submit" disabled={pendente}>
              {modo === "entrar" ? "Entrar" : "Criar conta"}
            </button>
            <button type="button" className="secundario" onClick={() => setModo(modo === "entrar" ? "criar" : "entrar")}>
              {modo === "entrar" ? "Criar conta" : "Já tenho conta"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
