import { DateTime } from "luxon";

// Monta a "tela da equipe": o dia de cada profissional, no fuso da empresa. Função pura (testável):
// a página só busca os dados e desenha o resultado.

export interface ProfissionalDia {
  id: string;
  nome: string;
}
export interface HorarioDia {
  profissional_id: string;
  dia_semana: number; // 1 = segunda ... 7 = domingo (igual ao luxon)
  inicio: string; // "09:00" ou "09:00:00"
  fim: string;
}
export interface BloqueioDia {
  id: string;
  profissional_id: string | null; // null = vale para a empresa toda
  inicio: Date;
  fim: Date;
  motivo: string | null;
}
export interface AgendamentoDia {
  id: string;
  profissional_id: string;
  inicio: Date;
  fim: Date;
  status: string;
  cliente: string | null;
  servico: string;
}

export type EstadoItem = "passado" | "agora" | "depois";

export interface ItemDia {
  id: string;
  tipo: "agendamento" | "bloqueio";
  inicio: Date;
  fim: Date;
  horario: string; // "14:30–15:15"
  titulo: string; // primeiro nome do cliente ou motivo do bloqueio
  detalhe: string; // serviço
  estado: EstadoItem;
  concluido: boolean;
  faltou: boolean;
  progresso: number; // 0..1, só faz sentido em "agora"
}

export interface ColunaDia {
  id: string;
  nome: string;
  expediente: string | null; // "09:00–12:00 · 13:00–18:00"
  situacao: { tipo: "atendendo" | "livre" | "folga" | "encerrado" | "bloqueado"; texto: string };
  itens: ItemDia[];
  totalAtendimentos: number;
}

export interface DiaDaEquipe {
  saudacao: string;
  data: string; // "sexta-feira, 4 de dezembro"
  colunas: ColunaDia[];
  totalAtendimentos: number;
  restantes: number;
}

/** Só o primeiro nome: a tela fica à vista na recepção (dado mínimo, LGPD). Nunca o telefone. */
export function primeiroNome(nome: string | null): string {
  const primeiro = (nome ?? "").trim().split(/\s+/)[0];
  return primeiro ? primeiro.slice(0, 20) : "Cliente";
}

export function saudacaoDoHorario(hora: number): string {
  if (hora < 5) return "Boa noite, time!";
  if (hora < 12) return "Bom dia, time!";
  if (hora < 18) return "Boa tarde, time!";
  return "Boa noite, time!";
}

const hhmm = (t: string) => t.slice(0, 5);

function minutosAte(alvo: Date, agora: Date): number {
  return Math.max(1, Math.round((alvo.getTime() - agora.getTime()) / 60_000));
}

function emQuanto(alvo: Date, agora: Date): string {
  const m = minutosAte(alvo, agora);
  if (m < 60) return `em ${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `em ${h}h${String(r).padStart(2, "0")}` : `em ${h}h`;
}

export function montarDiaDaEquipe(p: {
  agora: Date;
  fuso: string;
  profissionais: ProfissionalDia[];
  horarios: HorarioDia[];
  bloqueios: BloqueioDia[];
  agendamentos: AgendamentoDia[];
}): DiaDaEquipe {
  const local = DateTime.fromJSDate(p.agora, { zone: p.fuso }).setLocale("pt-BR");
  const inicioDia = local.startOf("day").toJSDate();
  const fimDia = local.endOf("day").toJSDate();
  const hora = (d: Date) => DateTime.fromJSDate(d, { zone: p.fuso }).toFormat("HH:mm");
  const agoraMs = p.agora.getTime();

  const estadoDe = (inicio: Date, fim: Date): EstadoItem =>
    fim.getTime() <= agoraMs ? "passado" : inicio.getTime() <= agoraMs ? "agora" : "depois";
  const progressoDe = (inicio: Date, fim: Date) =>
    Math.min(1, Math.max(0, (agoraMs - inicio.getTime()) / Math.max(1, fim.getTime() - inicio.getTime())));

  const colunas = p.profissionais.map((prof): ColunaDia => {
    const faixas = p.horarios
      .filter((h) => h.profissional_id === prof.id && h.dia_semana === local.weekday)
      .sort((a, b) => a.inicio.localeCompare(b.inicio));
    const expediente = faixas.length ? faixas.map((f) => `${hhmm(f.inicio)}–${hhmm(f.fim)}`).join(" · ") : null;

    const agendamentos: ItemDia[] = p.agendamentos
      .filter((a) => a.profissional_id === prof.id && a.status !== "cancelado")
      .filter((a) => a.fim > inicioDia && a.inicio < fimDia)
      .map((a) => ({
        id: a.id,
        tipo: "agendamento" as const,
        inicio: a.inicio,
        fim: a.fim,
        horario: `${hora(a.inicio)}–${hora(a.fim)}`,
        titulo: primeiroNome(a.cliente),
        detalhe: a.servico,
        estado: estadoDe(a.inicio, a.fim),
        concluido: a.status === "concluido",
        faltou: a.status === "faltou",
        progresso: progressoDe(a.inicio, a.fim),
      }));

    const bloqueios: ItemDia[] = p.bloqueios
      .filter((b) => (b.profissional_id === null || b.profissional_id === prof.id) && b.fim > inicioDia && b.inicio < fimDia)
      .map((b) => {
        const inicio = b.inicio < inicioDia ? inicioDia : b.inicio;
        const fim = b.fim > fimDia ? fimDia : b.fim;
        const diaTodo = b.inicio <= inicioDia && b.fim >= fimDia;
        return {
          id: b.id,
          tipo: "bloqueio" as const,
          inicio,
          fim,
          horario: diaTodo ? "dia todo" : `${hora(inicio)}–${hora(fim)}`,
          titulo: b.motivo?.trim() || "Horário bloqueado",
          detalhe: "",
          estado: estadoDe(inicio, fim),
          concluido: false,
          faltou: false,
          progresso: progressoDe(inicio, fim),
        };
      });

    const itens = [...agendamentos, ...bloqueios].sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
    // Mais de um ao mesmo tempo só em serviço com vagas por horário (ex.: lava-jato).
    const atendendo = agendamentos.filter((a) => a.estado === "agora" && !a.faltou);
    const bloqueadoAgora = bloqueios.find((b) => b.estado === "agora");
    const proximo = agendamentos.find((a) => a.estado === "depois");
    const folgaDiaToda = bloqueios.some((b) => b.horario === "dia todo");

    let situacao: ColunaDia["situacao"];
    if (folgaDiaToda || (!expediente && agendamentos.length === 0)) {
      situacao = { tipo: "folga", texto: "Folga hoje" };
    } else if (atendendo.length > 0) {
      const fim = new Date(Math.max(...atendendo.map((a) => a.fim.getTime())));
      const quem = atendendo.length === 1 ? atendendo[0].titulo : `${atendendo.length} clientes`;
      situacao = { tipo: "atendendo", texto: `Atendendo ${quem} até ${hora(fim)}` };
    } else if (bloqueadoAgora) {
      situacao = { tipo: "bloqueado", texto: `${bloqueadoAgora.titulo} até ${hora(bloqueadoAgora.fim)}` };
    } else if (proximo) {
      situacao = { tipo: "livre", texto: `Livre · próximo ${emQuanto(proximo.inicio, p.agora)}` };
    } else {
      const fimExpediente = faixas.length ? faixas[faixas.length - 1].fim : null;
      const acabou = fimExpediente ? local.toFormat("HH:mm") >= hhmm(fimExpediente) : true;
      situacao = acabou ? { tipo: "encerrado", texto: "Dia encerrado" } : { tipo: "livre", texto: "Livre pelo resto do dia" };
    }

    return {
      id: prof.id,
      nome: prof.nome,
      expediente,
      situacao,
      itens,
      totalAtendimentos: agendamentos.filter((a) => !a.faltou).length,
    };
  });

  // Quem tem atendimento ou expediente aparece primeiro; folgas por último.
  colunas.sort((a, b) => Number(a.situacao.tipo === "folga") - Number(b.situacao.tipo === "folga"));

  const todos = colunas.flatMap((c) => c.itens.filter((i) => i.tipo === "agendamento" && !i.faltou));
  return {
    saudacao: saudacaoDoHorario(local.hour),
    data: local.toFormat("cccc, d 'de' LLLL"),
    colunas,
    totalAtendimentos: todos.length,
    restantes: todos.filter((i) => i.estado !== "passado").length,
  };
}
