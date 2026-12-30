// Quantos clientes um serviço aceita no mesmo horário (servicos.vagas_por_horario).
// null = o normal: um por vez com cada profissional. De 2 a 100 = limite do serviço inteiro.

export const MAXIMO_VAGAS = 100;

/** Lê a caixinha + o número do formulário. Caixinha desmarcada = null. */
export function lerVagas(form: FormData): number | null {
  if (form.get("varios") !== "on") return null;
  const n = Number(form.get("vagas"));
  if (!Number.isInteger(n) || n < 2 || n > MAXIMO_VAGAS) throw new Error(`Informe um limite de 2 a ${MAXIMO_VAGAS} clientes por horário.`);
  return n;
}

export function textoVagas(vagas: number | null): string {
  return vagas ? `Até ${vagas}` : "1 por profissional";
}
