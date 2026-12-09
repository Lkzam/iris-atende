// Regras de chegada de mensagem que dependem da HORA em que ela foi escrita no WhatsApp, não da hora em que chegou
// aqui. Depois de reconectar o WhatsApp (QR Code, servidor fora do ar), mensagens de dias atrás chegam de uma vez.
// Funções puras: testadas em tests/unit/chegada.test.ts.

/** Atendente respondeu pelo celular: a IA fica quieta nessa conversa por este tempo. */
export const PAUSA_QUANDO_ATENDENTE_RESPONDE_HORAS = 12;

/** Mensagem de cliente escrita há mais que isso não vai para a IA (fica no painel para a equipe). */
export const IDADE_MAXIMA_PARA_IA_MS = 6 * 60 * 60_000;

/** Horário da mensagem; sem horário (ou no futuro, relógio errado) vale "agora". */
export function horarioDaMensagem(enviadaEm: Date | null, agora: Date): Date {
  return enviadaEm && enviadaEm.getTime() <= agora.getTime() ? enviadaEm : agora;
}

/** Mensagem antiga demais para a IA responder (ex.: áudio de domingo que só chegou na quarta). */
export function antigaDemaisParaIa(enviadaEm: Date | null, agora: Date): boolean {
  return agora.getTime() - horarioDaMensagem(enviadaEm, agora).getTime() > IDADE_MAXIMA_PARA_IA_MS;
}

/** Até quando a IA fica quieta depois de uma resposta do atendente, contando da hora em que ele respondeu. */
export function fimDaPausa(enviadaEm: Date | null, agora: Date): Date {
  return new Date(horarioDaMensagem(enviadaEm, agora).getTime() + PAUSA_QUANDO_ATENDENTE_RESPONDE_HORAS * 3_600_000);
}
