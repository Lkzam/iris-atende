import { diaRelativo } from "@/lib/atendimento/lembrete";
import { dataCurta, inicioDaEstadia } from "./regras";

const primeiroNome = (nome: string | null | undefined) => nome?.trim().split(/\s+/)[0]?.slice(0, 40) ?? "";

/** Texto do lembrete antes do check-in (sem dados além do primeiro nome). */
export function textoDoLembreteDeReserva(d: {
  cliente: string | null;
  empresa: string;
  quarto: string;
  entrada: string;
  saida: string;
  checkin: string;
  checkout: string;
  agora: Date;
  fuso: string;
}): string {
  const nome = primeiroNome(d.cliente);
  const chegada = inicioDaEstadia(d.entrada, d.checkin, d.fuso);
  return [
    `Olá${nome ? `, ${nome}` : ""}! 👋 Passando para lembrar da sua reserva na *${d.empresa}*:`,
    `*${d.quarto}*, entrada ${diaRelativo(chegada, d.agora, d.fuso)} a partir das *${d.checkin}* e saída ${dataCurta(d.saida)} até ${d.checkout}.`,
    "",
    "Pode confirmar que vem? Se precisar mudar as datas ou cancelar, é só responder aqui.",
    "",
    "_Mensagem automática._",
  ].join("\n");
}

