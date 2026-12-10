"use client";
import { useActionState } from "react";
import { definirSenha, type EstadoForm } from "@/app/entrar/acoes";
import { Marca } from "@/app/Marca";

export function FormNovaSenha({ email }: { email: string }) {
  const [estado, acao, pendente] = useActionState<EstadoForm, FormData>(definirSenha, {});
  return (
    <main className="centro">
      <div className="cartao">
        <Marca />
        <h1>Criar sua senha</h1>
        <p className="sutil">Conta: {email}</p>
        {estado.erro && <div className="aviso erro">{estado.erro}</div>}
        <form action={acao}>
          {/* Ajuda o gerenciador de senhas do navegador a guardar a senha na conta certa. */}
          <input type="email" name="usuario" autoComplete="username" value={email} readOnly hidden />
          <label htmlFor="senha">Senha nova</label>
          <input id="senha" name="senha" type="password" autoComplete="new-password" minLength={8} required />
          <label htmlFor="repetir">Repita a senha</label>
          <input id="repetir" name="repetir" type="password" autoComplete="new-password" minLength={8} required />
          <button type="submit" disabled={pendente} style={{ width: "100%", marginTop: 20 }}>
            {pendente ? "Salvando..." : "Salvar e entrar"}
          </button>
        </form>
      </div>
    </main>
  );
}
