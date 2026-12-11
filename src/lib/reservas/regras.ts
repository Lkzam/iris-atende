import { DateTime } from "luxon";

// Reservas por diária (pousada): regras puras, testadas em tests/unit/reservas.test.ts.
// Datas de entrada e saída são dias (AAAA-MM-DD) no fuso da empresa. A saída não conta como noite.

export interface RegrasHospedagem {
  checkin: string; // "14:00"
  checkout: string; // "12:00"
  minNoites: number;
  maxNoites: number;
  sinalPct: number; // 0 = sem sinal
  sinalPrazoHoras: number;
  janelaDias: number; // até quantos dias à frente aceita reserva
}

export const REGRAS_PADRAO: RegrasHospedagem = {
  checkin: "14:00",
  checkout: "12:00",
  minNoites: 1,
  maxNoites: 30,
  sinalPct: 0,
  sinalPrazoHoras: 24,
  janelaDias: 180,
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function noitesEntre(entrada: string, saida: string): number {
  const a = DateTime.fromISO(entrada, { zone: "utc" });
  const b = DateTime.fromISO(saida, { zone: "utc" });
  return Math.round(b.diff(a, "days").days);
}

/** Cada noite ocupada: de entrada até o dia anterior à saída. */
export function noitesDaReserva(entrada: string, saida: string): string[] {
  const n = noitesEntre(entrada, saida);
  const inicio = DateTime.fromISO(entrada, { zone: "utc" });
  return Array.from({ length: Math.max(0, n) }, (_, i) => inicio.plus({ days: i }).toISODate()!);
}

/** Motivo para o agente (ou null): datas no formato certo, futuras, dentro da janela e do mínimo/máximo de noites. */
export function problemaDasDatas(entrada: string, saida: string, regras: RegrasHospedagem, hoje: string): string | null {
  if (!DATA.test(entrada) || !DATA.test(saida) || !DateTime.fromISO(entrada).isValid || !DateTime.fromISO(saida).isValid) {
    return "Datas inválidas: use AAAA-MM-DD.";
  }
  if (entrada < hoje) return "A data de entrada já passou. Confirme as datas com o cliente.";
  const noites = noitesEntre(entrada, saida);
  if (noites < 1) return "A saída precisa ser pelo menos um dia depois da entrada.";
  if (noites < regras.minNoites) return `A estadia mínima é de ${regras.minNoites} noites. Avise o cliente.`;
  if (noites > regras.maxNoites) return `A estadia máxima pela conversa é de ${regras.maxNoites} noites. Para mais, use chamar_atendente.`;
  if (noitesEntre(hoje, entrada) > regras.janelaDias) return `Só aceitamos reservas até ${regras.janelaDias} dias à frente.`;
  return null;
}

/** Valor total e sinal (arredondado para cima, em centavos). */
export function valoresDaReserva(diariaCentavos: number, noites: number, sinalPct: number): { total: number; sinal: number } {
  const total = diariaCentavos * noites;
  const sinal = sinalPct > 0 ? Math.ceil((total * sinalPct) / 100) : 0;
  return { total, sinal };
}

/** Prazo para pagar o sinal: não passa do check-in (quem reserva para hoje tem até a hora de chegar). */
export function prazoDoSinal(agora: Date, horas: number, entrada: string, checkin: string, fuso: string): Date {
  const pelaRegra = agora.getTime() + horas * 3_600_000;
  const chegada = inicioDaEstadia(entrada, checkin, fuso).getTime();
  return new Date(Math.max(agora.getTime() + 30 * 60_000, Math.min(pelaRegra, chegada)));
}

/** Momento do check-in (data de entrada + hora de check-in, no fuso da empresa). */
export function inicioDaEstadia(entrada: string, checkin: string, fuso: string): Date {
  return DateTime.fromISO(`${entrada}T${checkin.slice(0, 5)}`, { zone: fuso }).toJSDate();
}

export interface QuartoCapacidade {
  id: string;
  quantidade: number;
}

export interface ReservaOcupando {
  quarto_id: string;
  entrada: string;
  saida: string;
  status: string;
}

const OCUPA = new Set(["aguardando_sinal", "confirmada"]);

/** Ocupação de cada tipo de quarto em cada dia: quarto -> dia -> quartos ocupados. */
export function ocupacaoPorDia(quartos: QuartoCapacidade[], reservas: ReservaOcupando[], dias: string[]): Map<string, Map<string, number>> {
  const mapa = new Map<string, Map<string, number>>();
  for (const q of quartos) mapa.set(q.id, new Map(dias.map((d) => [d, 0])));
  for (const r of reservas) {
    if (!OCUPA.has(r.status)) continue;
    const porDia = mapa.get(r.quarto_id);
    if (!porDia) continue;
    for (const d of dias) if (r.entrada <= d && r.saida > d) porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }
  return mapa;
}

/** Quantos quartos do tipo ficam livres em TODAS as noites do período (o que dá para reservar). */
export function vagasNoPeriodo(quarto: QuartoCapacidade, reservas: ReservaOcupando[], entrada: string, saida: string): number {
  const noites = noitesDaReserva(entrada, saida);
  const ocupacao = ocupacaoPorDia([quarto], reservas, noites).get(quarto.id)!;
  return Math.max(0, Math.min(...noites.map((n) => quarto.quantidade - (ocupacao.get(n) ?? 0))));
}

/** "sex, 12/12" */
export function dataCurta(data: string): string {
  return DateTime.fromISO(data).setLocale("pt-BR").toFormat("ccc, dd/MM");
}

export function centavosEmReais(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
