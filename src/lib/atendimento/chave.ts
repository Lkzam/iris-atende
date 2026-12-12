import { sha256 } from "@/lib/cripto";

// A chave de idempotência (conversa + o que foi pedido) evita reserva duplicada quando a mesma mensagem é processada
// duas vezes. Mas o cliente pode cancelar e pedir exatamente a mesma coisa na mesma conversa: aí o banco devolve a
// reserva cancelada como 'existente' e a IA confirmaria algo que não existe (aconteceu em 11/12/2026).
// Por isso, se a chave cair num registro cancelado, deriva uma chave nova a partir dele e tenta de novo.
const CANCELADOS = new Set(["cancelada", "cancelado"]);
const MAX_TENTATIVAS = 20;

export async function criarComChave<R extends { resultado: string }>(
  chaveBase: string,
  registro: (r: R) => { id: string; status?: string } | undefined,
  chamar: (chave: string) => Promise<R>,
): Promise<R> {
  let chave = chaveBase;
  for (let i = 0; i < MAX_TENTATIVAS; i++) {
    const r = await chamar(chave);
    const existente = r.resultado === "existente" ? registro(r) : undefined;
    if (!existente || !CANCELADOS.has(existente.status ?? "")) return r;
    chave = sha256(`${chave}|${existente.id}`);
  }
  throw new Error("muitas reservas canceladas com o mesmo pedido nesta conversa");
}
