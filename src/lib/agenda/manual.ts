import { DateTime } from "luxon";

/**
 * Agendamento feito pela equipe no painel (cliente que ligou, apareceu no balcão ou que já vinha de outra agenda).
 * Aqui só as contas puras; quem grava é a server action em src/app/painel/agenda/novo/acoes.ts,
 * sempre pela função criar_agendamento do banco (a mesma da IA).
 */

export const REPETICOES = {
  nao: { dias: 0, rotulo: "Não repete" },
  semanal: { dias: 7, rotulo: "Toda semana" },
  quinzenal: { dias: 14, rotulo: "A cada 2 semanas" },
  mensal4: { dias: 28, rotulo: "A cada 4 semanas" },
} as const;
export type Repeticao = keyof typeof REPETICOES;
export const MAXIMO_VEZES = 26; // meio ano toda semana

/**
 * Número digitado pela equipe → formato do WhatsApp (só dígitos, com DDI).
 * "(11) 98765-4321" → "5511987654321". Número sem DDI de 10/11 dígitos é tratado como do Brasil.
 */
export function normalizarTelefone(texto: string): string | null {
  let d = texto.replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return /^[0-9]{8,15}$/.test(d) ? d : null;
}

/**
 * O WhatsApp guarda muitos celulares do Brasil sem o 9 da frente (55 + DDD + 8 dígitos).
 * Para achar o cliente que já conversou com a IA, procura as duas formas.
 */
export function variantesDoTelefone(tel: string): string[] {
  if (/^55\d{2}9\d{8}$/.test(tel)) return [tel, tel.slice(0, 4) + tel.slice(5)];
  if (/^55\d{2}[6-9]\d{7}$/.test(tel)) return [tel, `${tel.slice(0, 4)}9${tel.slice(4)}`];
  return [tel];
}

/**
 * Datas de início de cada ocorrência, no fuso da empresa (a hora fica a mesma mesmo se o fuso mudar de horário).
 * Devolve null se a data/hora for inválida.
 */
export function ocorrencias(p: { data: string; hora: string; fuso: string; repeticao: Repeticao; vezes: number }): Date[] | null {
  const primeira = DateTime.fromISO(`${p.data}T${p.hora}`, { zone: p.fuso });
  if (!primeira.isValid || !/^\d{4}-\d{2}-\d{2}$/.test(p.data) || !/^\d{2}:\d{2}$/.test(p.hora)) return null;
  const passo = REPETICOES[p.repeticao]?.dias ?? 0;
  const vezes = passo === 0 ? 1 : Math.min(Math.max(Math.trunc(p.vezes) || 1, 1), MAXIMO_VEZES);
  return Array.from({ length: vezes }, (_, i) => primeira.plus({ days: passo * i }).toJSDate());
}
