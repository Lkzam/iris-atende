// Situação da assinatura de uma empresa. Função pura: testada em tests/unit/assinatura.test.ts.
//
// validade = o maior entre o fim do teste grátis e o "pago até".
//   antes da validade ............ "teste" (nunca pagou) ou "ativa"
//   até N dias depois ............ "tolerancia": tudo funciona, com faixa de aviso no painel
//   depois disso ................. "bloqueada": a IA para e o painel abre só a tela de assinatura
// Bloqueio manual (admin) corta na hora. "isenta" (conta da casa) nunca bloqueia.

export const DIAS_POR_PAGAMENTO = 30;
const DIA_MS = 24 * 60 * 60_000;

export interface DadosAssinatura {
  teste_ate: string | Date;
  pago_ate: string | Date | null;
  bloqueada: boolean;
  isenta: boolean;
  motivo_bloqueio?: string | null;
}

export type EstadoAssinatura = "isenta" | "teste" | "ativa" | "tolerancia" | "bloqueada";

export interface Situacao {
  estado: EstadoAssinatura;
  /** Até quando está pago (ou o fim do teste). */
  validade: Date;
  /** Quando a IA para, se ninguém pagar (validade + tolerância). */
  bloqueiaEm: Date;
  /** Dias até a validade (negativo = vencida há tantos dias). */
  diasRestantes: number;
  /** Dias até o bloqueio (só faz sentido em "tolerancia"). */
  diasAteBloquear: number;
  bloqueioManual: boolean;
  motivo: string | null;
}

const data = (v: string | Date) => (v instanceof Date ? v : new Date(v));
const diasEntre = (de: Date, ate: Date) => Math.ceil((ate.getTime() - de.getTime()) / DIA_MS);

export function situacaoDaAssinatura(a: DadosAssinatura, agora: Date, diasTolerancia: number): Situacao {
  const teste = data(a.teste_ate);
  const pago = a.pago_ate ? data(a.pago_ate) : null;
  const validade = pago && pago.getTime() > teste.getTime() ? pago : teste;
  const bloqueiaEm = new Date(validade.getTime() + Math.max(0, diasTolerancia) * DIA_MS);
  const base = {
    validade,
    bloqueiaEm,
    diasRestantes: diasEntre(agora, validade),
    diasAteBloquear: diasEntre(agora, bloqueiaEm),
    bloqueioManual: false,
    motivo: null as string | null,
  };

  if (a.isenta) return { ...base, estado: "isenta" };
  if (a.bloqueada) {
    return { ...base, estado: "bloqueada", bloqueioManual: true, motivo: a.motivo_bloqueio?.trim() || "Bloqueada pelo suporte." };
  }
  if (agora.getTime() <= validade.getTime()) return { ...base, estado: pago && pago.getTime() > teste.getTime() ? "ativa" : "teste" };
  if (agora.getTime() <= bloqueiaEm.getTime()) return { ...base, estado: "tolerancia" };
  return { ...base, estado: "bloqueada", motivo: "Assinatura vencida." };
}

/** A IA pode atender? Só não pode quando está bloqueada. */
export function iaLiberada(s: Situacao): boolean {
  return s.estado !== "bloqueada";
}

/** Faixa de aviso no topo do painel (ou null quando não há nada a dizer). */
export function avisoDoPainel(s: Situacao): { texto: string; urgente: boolean } | null {
  const dias = (n: number) => (n <= 1 ? "1 dia" : `${n} dias`);
  if (s.estado === "teste" && s.diasRestantes <= 3) {
    return { texto: `Seu teste grátis acaba em ${dias(Math.max(1, s.diasRestantes))}. Assine para a IA continuar atendendo.`, urgente: false };
  }
  if (s.estado === "tolerancia") {
    return { texto: `Assinatura vencida. A IA para de atender em ${dias(Math.max(1, s.diasAteBloquear))} se o pagamento não chegar.`, urgente: true };
  }
  return null;
}
