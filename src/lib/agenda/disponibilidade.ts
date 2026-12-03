// Cálculo puro de horários livres (sem banco, sem rede): fácil de testar.
import { DateTime, Interval } from "luxon";

export interface Expediente {
  diaSemana: number; // 1 = segunda ... 7 = domingo
  inicio: string; // "09:00" ou "09:00:00"
  fim: string;
}

export interface Ocupado {
  inicio: Date;
  fim: Date;
}

export interface ParametrosDia {
  fuso: string;
  data: string; // "2027-01-10" no fuso da empresa
  duracaoMin: number;
  intervaloMin: number; // de quanto em quanto começam os horários (ex.: 30)
  expediente: Expediente[];
  ocupados: Ocupado[];
  agora: Date;
  antecedenciaMinHoras: number;
}

function hora(texto: string): { hour: number; minute: number } {
  const [h, m] = texto.split(":").map(Number);
  return { hour: h, minute: m };
}

/** Horários de início livres num dia, para um profissional. Devolve Date (UTC). */
export function horariosLivresNoDia(p: ParametrosDia): Date[] {
  const dia = DateTime.fromISO(p.data, { zone: p.fuso });
  if (!dia.isValid) return [];
  const limite = DateTime.fromJSDate(p.agora).plus({ hours: p.antecedenciaMinHoras });
  const ocupados = p.ocupados.map((o) => Interval.fromDateTimes(DateTime.fromJSDate(o.inicio), DateTime.fromJSDate(o.fim)));
  const livres: Date[] = [];

  for (const faixa of p.expediente.filter((e) => e.diaSemana === dia.weekday)) {
    const abre = dia.set({ ...hora(faixa.inicio), second: 0, millisecond: 0 });
    const fecha = dia.set({ ...hora(faixa.fim), second: 0, millisecond: 0 });
    for (let inicio = abre; inicio.plus({ minutes: p.duracaoMin }) <= fecha; inicio = inicio.plus({ minutes: p.intervaloMin })) {
      if (inicio < limite) continue;
      const candidato = Interval.fromDateTimes(inicio, inicio.plus({ minutes: p.duracaoMin }));
      if (ocupados.some((o) => o.overlaps(candidato))) continue;
      livres.push(inicio.toJSDate());
    }
  }
  return livres.sort((a, b) => a.getTime() - b.getTime());
}

/** Datas (yyyy-mm-dd, no fuso) de um intervalo de dias a partir de `data`. */
export function diasAPartirDe(data: string, quantidade: number, fuso: string): string[] {
  const inicio = DateTime.fromISO(data, { zone: fuso });
  return Array.from({ length: quantidade }, (_, i) => inicio.plus({ days: i }).toISODate()!).filter(Boolean);
}

/** Começo e fim (UTC) de um conjunto de dias no fuso da empresa, para buscar ocupações. */
export function janelaDosDias(datas: string[], fuso: string): { inicio: Date; fim: Date } {
  const primeiro = DateTime.fromISO(datas[0], { zone: fuso }).startOf("day");
  const ultimo = DateTime.fromISO(datas[datas.length - 1], { zone: fuso }).endOf("day");
  return { inicio: primeiro.toJSDate(), fim: ultimo.toJSDate() };
}

export function formatarHorario(data: Date, fuso: string): string {
  return DateTime.fromJSDate(data, { zone: fuso }).setLocale("pt-BR").toFormat("HH:mm");
}

export function formatarDataHora(data: Date, fuso: string): string {
  return DateTime.fromJSDate(data, { zone: fuso }).setLocale("pt-BR").toFormat("cccc, dd/MM 'às' HH:mm");
}

/** Converte "2027-01-10T14:30" (horário local da empresa, como o agente informa) em Date. */
export function localParaData(textoLocal: string, fuso: string): Date | null {
  const dt = DateTime.fromISO(textoLocal, { zone: fuso });
  return dt.isValid ? dt.toJSDate() : null;
}

export function dataLocalIso(data: Date, fuso: string): string {
  return DateTime.fromJSDate(data, { zone: fuso }).toFormat("yyyy-MM-dd'T'HH:mm");
}
