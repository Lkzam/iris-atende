"use client";
import { useActionState } from "react";
import { assinar, type EstadoAssinar } from "./acoes";

/** Dados de quem paga (o Asaas exige CPF ou CNPJ para emitir a cobrança). */
export function FormAssinar({ email }: { email: string }) {
  const [estado, acao, pendente] = useActionState<EstadoAssinar, FormData>(assinar, {});
  return (
    <form action={acao}>
      {estado.erro && <div className="aviso erro">{estado.erro}</div>}
      <label htmlFor="nome">Nome de quem paga (pessoa ou empresa)</label>
      <input id="nome" name="nome" autoComplete="name" required maxLength={120} />
      <label htmlFor="cpfCnpj">CPF ou CNPJ</label>
      <input id="cpfCnpj" name="cpfCnpj" inputMode="numeric" required maxLength={18} />
      <label htmlFor="email">E-mail para a cobrança</label>
      <input id="email" name="email" type="email" defaultValue={email} required />
      <label htmlFor="telefone">Celular (opcional, para o Asaas avisar do vencimento)</label>
      <input id="telefone" name="telefone" inputMode="tel" maxLength={16} />
      <button type="submit" disabled={pendente} style={{ marginTop: 16 }}>
        {pendente ? "Criando a cobrança..." : "Assinar e ir para o pagamento"}
      </button>
      <p className="sutil" style={{ marginTop: 10 }}>
        Você escolhe PIX, boleto ou cartão na página segura do Asaas. A cobrança se repete todo mês e você pode cancelar quando quiser.
      </p>
    </form>
  );
}
