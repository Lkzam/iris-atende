// Reservas de mesa (restaurante): regras puras, sem banco nem rede. Testadas em tests/unit/mesas.test.ts.
// A trava de verdade é a função criar_reserva_mesa no banco; isto aqui só calcula o que a IA e o painel mostram.
import { DateTime } from "luxon";

export interface RegrasMesa {
  duracaoMin: number; // quanto tempo a reserva segura a mesa
  intervaloMin: number; // de quanto em quanto começam os horários (15/30/60)
  toleranciaMin: number; // atraso aceito antes de liberar a mesa
  grupoMax: number; // acima disso a IA passa para a equipe
  antecedenciaMinHoras: number;
  janelaDias: number;
}

export const REGRAS_MESA_PADRAO: RegrasMesa = {
  duracaoMin: 120,
  intervaloMin: 30,
  toleranciaMin: 15,
  grupoMax: 10,
  antecedenciaMinHoras: 1,
  janelaDias: 60,
};

export interface HorarioReserva {
  dia_semana: number; // 1 = segunda ... 7 = domingo
  inicio: string; // "19:00" ou "19:00:00": primeiro horário de reserva
  fim: string; // último horário de reserva (inclusive)
}

export interface TipoMesa {
  id: string;
  lugares: number;
  quantidade: number;
}

export interface ReservaOcupando {
  mesa_id: string;
  inicio: Date;
  fim: Date;
}

export interface Fechado {
  inicio: Date;
  fim: Date;
}

const FAIXA = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

/** "12:00-14:30, 19:00-22:00" -> faixas válidas (o fim é o último horário em que aceita reserva). */
export function lerFaixas(texto: string): { inicio: string; fim: string }[] {
  return texto
    .split(",")
    .map((t) => t.replace(/\s/g, ""))
    .filter((t) => FAIXA.test(t))
    .map((t) => {
      const [inicio, fim] = t.split("-");
      return { inicio, fim };
    })
    .filter((f) => f.fim >= f.inicio);
}

const hm = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return { hour: h, minute: m };
};

/** Todos os horários de início do dia (sem olhar ocupação), em ordem. */
export function horariosDoDia(data: string, horarios: HorarioReserva[], intervaloMin: number, fuso: string): DateTime[] {
  const dia = DateTime.fromISO(data, { zone: fuso });
  if (!dia.isValid) return [];
  const saida: DateTime[] = [];
  for (const f of horarios.filter((h) => h.dia_semana === dia.weekday)) {
    const fim = dia.set({ ...hm(f.fim), second: 0, millisecond: 0 });
    for (let t = dia.set({ ...hm(f.inicio), second: 0, millisecond: 0 }); t <= fim; t = t.plus({ minutes: intervaloMin })) {
      saida.push(t);
    }
  }
  return saida.sort((a, b) => a.toMillis() - b.toMillis()).filter((t, i, l) => i === 0 || t.toMillis() !== l[i - 1].toMillis());
}

const cruza = (a1: Date, a2: Date, b1: Date, b2: Date) => a1 < b2 && b1 < a2;

/**
 * Menor tipo de mesa que cabe o grupo e tem unidade livre no período. Igual à função mesa_livre do banco.
 * Devolve null se lotado.
 */
export function mesaLivre(mesas: TipoMesa[], reservas: ReservaOcupando[], pessoas: number, inicio: Date, fim: Date): TipoMesa | null {
  const cabem = mesas.filter((m) => m.lugares >= pessoas).sort((a, b) => a.lugares - b.lugares);
  for (const m of cabem) {
    const ocupadas = reservas.filter((r) => r.mesa_id === m.id && cruza(r.inicio, r.fim, inicio, fim)).length;
    if (ocupadas < m.quantidade) return m;
  }
  return null;
}

/** Horários livres de um dia para o grupo (respeita antecedência, restaurante fechado e mesas ocupadas). */
export function horariosLivres(p: {
  data: string;
  pessoas: number;
  horarios: HorarioReserva[];
  mesas: TipoMesa[];
  reservas: ReservaOcupando[];
  fechados: Fechado[];
  regras: RegrasMesa;
  agora: Date;
  fuso: string;
}): DateTime[] {
  const limite = DateTime.fromJSDate(p.agora).plus({ hours: p.regras.antecedenciaMinHoras });
  return horariosDoDia(p.data, p.horarios, p.regras.intervaloMin, p.fuso).filter((t) => {
    if (t < limite) return false;
    const inicio = t.toJSDate();
    const fim = t.plus({ minutes: p.regras.duracaoMin }).toJSDate();
    if (p.fechados.some((f) => cruza(f.inicio, f.fim, inicio, fim))) return false;
    return mesaLivre(p.mesas, p.reservas, p.pessoas, inicio, fim) !== null;
  });
}

/** Problema com o pedido antes de procurar mesa (texto para a IA), ou null. */
export function problemaDoPedido(pessoas: number, mesas: TipoMesa[], regras: RegrasMesa): string | null {
  if (pessoas > regras.grupoMax) {
    return `Grupo de ${pessoas} pessoas: acima de ${regras.grupoMax}, a reserva é combinada com a equipe. Use chamar_atendente.`;
  }
  if (!mesas.some((m) => m.lugares >= pessoas)) {
    return `Nenhuma mesa comporta ${pessoas} pessoas. Use chamar_atendente para a equipe ver se junta mesas.`;
  }
  return null;
}

/** Ocupação por horário para o painel: quantas mesas de cada tipo estão ocupadas em cada horário do dia. */
export function ocupacaoPorHorario(mesas: TipoMesa[], reservas: ReservaOcupando[], horarios: DateTime[], duracaoMin: number) {
  return horarios.map((t) => {
    const inicio = t.toJSDate();
    const fim = t.plus({ minutes: duracaoMin }).toJSDate();
    return {
      horario: t,
      porMesa: new Map(mesas.map((m) => [m.id, reservas.filter((r) => r.mesa_id === m.id && cruza(r.inicio, r.fim, inicio, fim)).length])),
    };
  });
}

/** "qui, 24/12 às 19:30" */
export function quandoCurto(inicio: Date, fuso: string): string {
  return DateTime.fromJSDate(inicio, { zone: fuso }).setLocale("pt-BR").toFormat("ccc, dd/MM 'às' HH:mm");
}
