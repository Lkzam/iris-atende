// O que fazer quando a IA (API da Anthropic) não responde. Funções puras: testadas em tests/unit/resiliencia.test.ts.
//
// Regra: mensagem de cliente NUNCA se perde. Ela fica "pendente" no banco; a conversa guarda quantas vezes falhou
// e quando tentar de novo (espera crescente, até 15 min). A varredura (a cada minuto) respeita essa espera.
// Quando a IA volta, responde tudo de uma vez e pede desculpas pela demora.

/** Depois disso a mensagem vira erro para a equipe responder (resposta automática fora de hora não ajuda ninguém). */
export const ESPERA_MAXIMA_MS = 24 * 60 * 60_000;
/** A partir deste atraso a IA pede desculpas pela demora. */
export const ATRASO_PARA_DESCULPAS_MS = 5 * 60_000;
/** Na 2ª falha seguida (já passou ~1 min) vira alerta no painel; 1 falha isolada é só um soluço da rede. */
export const FALHAS_PARA_ALERTAR = 2;

/**
 * A falha é da IA/rede (tentar de novo depois) ou da própria mensagem (não adianta repetir)?
 * Fora do ar, sobrecarga (529), limite (429), sem crédito (402) e chave inválida (401) contam como "IA indisponível":
 * do ponto de vista do cliente é a mesma coisa, e a mensagem precisa esperar.
 */
export function ehFalhaDaIa(erro: unknown): boolean {
  if (!erro || typeof erro !== "object") return false;
  const { status, name } = erro as { status?: unknown; name?: unknown };
  if (name === "APIConnectionError" || name === "APIConnectionTimeoutError") return true;
  if (typeof status !== "number") return false;
  return [401, 402, 403, 408, 409, 429, 499].includes(status) || status >= 500;
}

/** 1ª falha: 1 min; depois 2, 4, 8 e no máximo 15 min entre tentativas. */
export function proximaTentativa(falhas: number, agora: Date): Date {
  const minutos = Math.min(2 ** Math.max(0, falhas - 1), 15);
  return new Date(agora.getTime() + minutos * 60_000);
}

export function atrasoEmMinutos(primeiraPendente: Date, agora: Date): number {
  return Math.max(0, Math.floor((agora.getTime() - primeiraPendente.getTime()) / 60_000));
}

export function resumoDoErro(erro: unknown): string {
  if (erro && typeof erro === "object") {
    const { status, message } = erro as { status?: unknown; message?: unknown };
    const texto = typeof message === "string" ? message : String(erro);
    return `${typeof status === "number" ? `HTTP ${status}: ` : ""}${texto}`.slice(0, 300);
  }
  return String(erro).slice(0, 300);
}
