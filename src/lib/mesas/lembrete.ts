import { DateTime } from "luxon";
import { diaRelativo } from "@/lib/atendimento/lembrete";

const primeiroNome = (nome: string | null | undefined) => nome?.trim().split(/\s+/)[0]?.slice(0, 40) ?? "";

/** Texto do lembrete da reserva de mesa (sem dados além do primeiro nome). */
export function textoDoLembreteDeMesa(d: {
  cliente: string | null;
  empresa: string;
  inicio: Date;
  pessoas: number;
  toleranciaMin: number;
  agora: Date;
  fuso: string;
}): string {
  const nome = primeiroNome(d.cliente);
  const hora = DateTime.fromJSDate(d.inicio, { zone: d.fuso }).toFormat("HH:mm");
  return [
    `Olá${nome ? `, ${nome}` : ""}! 👋 Passando para lembrar da sua reserva na *${d.empresa}*:`,
    `Mesa para *${d.pessoas} pessoa${d.pessoas > 1 ? "s" : ""}*, ${diaRelativo(d.inicio, d.agora, d.fuso)} às *${hora}*.`,
    d.toleranciaMin > 0 ? `A mesa fica segurada por ${d.toleranciaMin} minutos depois do horário.` : "",
    "",
    "Pode confirmar que vem? Se precisar mudar o horário ou cancelar, é só responder aqui.",
    "",
    "_Mensagem automática._",
  ]
    .filter((l, i, todas) => l !== "" || todas[i - 1] !== "")
    .join("\n");
}
