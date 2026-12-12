import { DateTime } from "luxon";

// Fechamento por área (migração 0015): bloqueio sem profissional fecha tudo ou só uma parte do negócio.
export type Area = "tudo" | "agenda" | "quartos" | "mesas";

export const AREAS: { valor: Area; nome: string }[] = [
  { valor: "tudo", nome: "Tudo (agenda, quartos e mesas)" },
  { valor: "agenda", nome: "Só a agenda (profissionais)" },
  { valor: "quartos", nome: "Só os quartos (pousada)" },
  { valor: "mesas", nome: "Só as mesas (restaurante)" },
];

export const nomeDaArea = (area: string) => AREAS.find((a) => a.valor === area)?.nome ?? "Tudo";

export function lerArea(valor: unknown): Area {
  return AREAS.some((a) => a.valor === valor) ? (valor as Area) : "tudo";
}

/** Valores de `bloqueios.area` que fecham esta parte do negócio. */
export const areasQueFecham = (area: Exclude<Area, "tudo">): Area[] => ["tudo", area];

/** Noites (entrada inclusive, saída exclusive) que caem num período fechado, no fuso da empresa. Igual a reserva_noites_fechadas. */
export function noitesFechadas(fechados: { inicio: Date; fim: Date }[], entrada: string, saida: string, fuso: string): string[] {
  const noites: string[] = [];
  const fim = DateTime.fromISO(saida, { zone: fuso });
  for (let d = DateTime.fromISO(entrada, { zone: fuso }); d < fim; d = d.plus({ days: 1 })) {
    const de = d.startOf("day").toJSDate();
    const ate = d.plus({ days: 1 }).startOf("day").toJSDate();
    if (fechados.some((f) => f.inicio < ate && f.fim > de)) noites.push(d.toISODate()!);
  }
  return noites;
}
