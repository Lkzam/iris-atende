import { DateTime } from "luxon";

// Lembrete antes do horário: regras puras (testadas). O envio fica em lembretes.ts.

/** Não manda lembrete de madrugada: só das 7h às 21h no fuso da empresa. */
export function horarioDeMandarLembrete(agora: Date, fuso: string): boolean {
  const hora = DateTime.fromJSDate(agora, { zone: fuso }).hour;
  return hora >= 7 && hora < 21;
}

/** "hoje", "amanhã" ou "sexta-feira (12/12)". */
export function diaRelativo(inicio: Date, agora: Date, fuso: string): string {
  const dia = DateTime.fromJSDate(inicio, { zone: fuso }).setLocale("pt-BR").startOf("day");
  const hoje = DateTime.fromJSDate(agora, { zone: fuso }).startOf("day");
  const diferenca = Math.round(dia.diff(hoje, "days").days);
  if (diferenca === 0) return "hoje";
  if (diferenca === 1) return "amanhã";
  return `${dia.toFormat("cccc")} (${dia.toFormat("dd/MM")})`;
}

const primeiroNome = (nome: string | null | undefined) => nome?.trim().split(/\s+/)[0]?.slice(0, 40) ?? "";

export function textoDoLembrete(d: {
  cliente: string | null;
  servico: string;
  profissional: string;
  inicio: Date;
  agora: Date;
  fuso: string;
  empresa: string;
}): string {
  const nome = primeiroNome(d.cliente);
  const hora = DateTime.fromJSDate(d.inicio, { zone: d.fuso }).toFormat("HH:mm");
  return [
    `Olá${nome ? `, ${nome}` : ""}! 👋 Passando para lembrar do seu horário na *${d.empresa}*:`,
    `*${d.servico}* com ${d.profissional}, ${diaRelativo(d.inicio, d.agora, d.fuso)} às *${hora}*.`,
    "",
    "Pode confirmar que vem? Se precisar remarcar ou cancelar, é só responder aqui.",
    "",
    "_Mensagem automática._",
  ].join("\n");
}
