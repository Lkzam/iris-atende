// Teto de gasto de IA por mês. Função pura (testada em tests/unit/teto.test.ts).
// O cliente nunca vê dólares: o painel mostra só a porcentagem do limite do plano.

export const AVISO_TETO_PCT = 80;

export interface SituacaoTeto {
  gastoUsd: number;
  tetoUsd: number;
  /** 0 a 100+ (pode passar de 100 porque a resposta em andamento termina). */
  pct: number;
  perto: boolean;
  estourado: boolean;
}

export function situacaoDoTeto(gastoUsd: number, tetoUsd: number): SituacaoTeto {
  const teto = tetoUsd > 0 ? tetoUsd : Infinity;
  const pct = Number.isFinite(teto) ? Math.floor((gastoUsd / teto) * 100) : 0;
  return { gastoUsd, tetoUsd, pct, perto: pct >= AVISO_TETO_PCT && pct < 100, estourado: gastoUsd >= teto };
}

/** "2026-12" no horário de Brasília: chave do aviso de teto (um por mês). */
export function mesDeBrasilia(agora: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts(agora);
  return `${p.find((x) => x.type === "year")!.value}-${p.find((x) => x.type === "month")!.value}`;
}

/** Dia 1 do mês seguinte (Brasília), quando o teto zera. */
export function proximaVirada(agora: Date): Date {
  const [a, m] = mesDeBrasilia(agora).split("-").map(Number);
  const ano = m === 12 ? a + 1 : a;
  const mes = m === 12 ? 1 : m + 1;
  return new Date(`${ano}-${String(mes).padStart(2, "0")}-01T00:00:00-03:00`);
}
