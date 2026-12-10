import { DateTime } from "luxon";

// Relatório do mês: contas puras (testadas). A página só busca os dados e mostra.

export interface AgendamentoDoMes {
  status: "confirmado" | "cancelado" | "concluido" | "faltou";
  origem: string;
  inicio: Date;
  preco_centavos: number | null;
  forma_pagamento: string | null;
  pagamento_confirmado_em: string | null;
  lembrete_enviado_em: string | null;
  cliente_confirmou_em: string | null;
  servico: string;
  profissional: string;
}

export interface Contagem {
  nome: string;
  quantidade: number;
  centavos: number;
}

export interface RelatorioDoMes {
  agendados: number; // tudo que não foi cancelado
  pelaIa: number;
  cancelados: number;
  concluidos: number;
  faltas: number;
  semMarcacao: number; // já passou, ninguém marcou "concluído" nem "faltou"
  aRealizar: number;
  taxaFaltas: number | null; // faltas ÷ horários que já passaram (null se nenhum passou)
  faturamentoCentavos: number; // estimado: preço dos não cancelados e sem falta
  pixRecebidos: { quantidade: number; centavos: number };
  pixAConferir: number;
  lembretesEnviados: number;
  confirmaramPeloLembrete: number;
  porServico: Contagem[];
  porProfissional: Contagem[];
  porDiaDaSemana: number[]; // índice 0 = segunda ... 6 = domingo
  porHora: { hora: number; quantidade: number }[]; // horários mais procurados, do mais cheio para o menos
}

/** Início e fim (exclusivo) do mês "AAAA-MM" no fuso da empresa. Mês inválido = mês atual. */
export function limitesDoMes(mes: string | undefined, fuso: string, agora: Date): { inicio: Date; fim: Date; chave: string } {
  let d = mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? DateTime.fromFormat(mes, "yyyy-MM", { zone: fuso }) : null;
  if (!d?.isValid) d = DateTime.fromJSDate(agora, { zone: fuso });
  const inicio = d.startOf("month");
  return { inicio: inicio.toJSDate(), fim: inicio.plus({ months: 1 }).toJSDate(), chave: inicio.toFormat("yyyy-MM") };
}

function somar(mapa: Map<string, Contagem>, nome: string, centavos: number) {
  const atual = mapa.get(nome) ?? { nome, quantidade: 0, centavos: 0 };
  atual.quantidade++;
  atual.centavos += centavos;
  mapa.set(nome, atual);
}

const ordenar = (m: Map<string, Contagem>) => [...m.values()].sort((x, y) => y.quantidade - x.quantidade || x.nome.localeCompare(y.nome));

export function relatorioDoMes(lista: AgendamentoDoMes[], fuso: string, agora: Date): RelatorioDoMes {
  const r: RelatorioDoMes = {
    agendados: 0,
    pelaIa: 0,
    cancelados: 0,
    concluidos: 0,
    faltas: 0,
    semMarcacao: 0,
    aRealizar: 0,
    taxaFaltas: null,
    faturamentoCentavos: 0,
    pixRecebidos: { quantidade: 0, centavos: 0 },
    pixAConferir: 0,
    lembretesEnviados: 0,
    confirmaramPeloLembrete: 0,
    porServico: [],
    porProfissional: [],
    porDiaDaSemana: [0, 0, 0, 0, 0, 0, 0],
    porHora: [],
  };
  const servicos = new Map<string, Contagem>();
  const profissionais = new Map<string, Contagem>();
  const horas = new Map<number, number>();

  for (const a of lista) {
    if (a.lembrete_enviado_em) r.lembretesEnviados++;
    if (a.status === "cancelado") {
      r.cancelados++;
      continue;
    }
    r.agendados++;
    if (a.origem === "ia") r.pelaIa++;
    if (a.status === "concluido") r.concluidos++;
    else if (a.status === "faltou") r.faltas++;
    else if (a.inicio.getTime() <= agora.getTime()) r.semMarcacao++;
    else r.aRealizar++;
    if (a.lembrete_enviado_em && a.cliente_confirmou_em) r.confirmaramPeloLembrete++;

    const preco = a.preco_centavos ?? 0;
    const valeu = a.status !== "faltou";
    if (valeu) r.faturamentoCentavos += preco;
    if (a.forma_pagamento === "pix") {
      if (a.pagamento_confirmado_em) {
        r.pixRecebidos.quantidade++;
        r.pixRecebidos.centavos += preco;
      } else r.pixAConferir++;
    }
    somar(servicos, a.servico, valeu ? preco : 0);
    somar(profissionais, a.profissional, valeu ? preco : 0);
    const local = DateTime.fromJSDate(a.inicio, { zone: fuso });
    r.porDiaDaSemana[local.weekday - 1]++;
    horas.set(local.hour, (horas.get(local.hour) ?? 0) + 1);
  }

  const passaram = r.concluidos + r.faltas + r.semMarcacao;
  r.taxaFaltas = passaram > 0 ? r.faltas / passaram : null;
  r.porServico = ordenar(servicos);
  r.porProfissional = ordenar(profissionais);
  r.porHora = [...horas.entries()].map(([hora, quantidade]) => ({ hora, quantidade })).sort((x, y) => y.quantidade - x.quantidade || x.hora - y.hora);
  return r;
}
