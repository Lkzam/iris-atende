// Métricas da avaliação do classificador. Funções puras (testadas em tests/unit/metricas.test.ts).
// O runner (evals/classificacao.eval.ts) chama a IA de verdade e usa isto para dar NÚMEROS, não impressões:
// ao trocar o prompt ou o modelo, roda de novo e compara com a rodada anterior.

import { CATEGORIAS, geraAlerta, type Classificacao } from "@/lib/agente/classificador";

export type Rotulo = Pick<Classificacao, "categoria" | "prioridade" | "precisa_humano">;

export interface CasoAvaliado {
  id: string;
  esperado: Rotulo;
  /** null quando a chamada falhou ou a resposta veio fora do formato (conta como erro). */
  obtido: Rotulo | null;
  falha?: string;
}

export interface MetricaClasse {
  precisao: number;
  revocacao: number;
  f1: number;
  suporte: number;
}

export interface Resultado {
  total: number;
  falhas: number;
  acuracia: { categoria: number; prioridade: number; precisa_humano: number; tudo_certo: number };
  porCategoria: Record<string, MetricaClasse>;
  f1Macro: number;
  /** O mais importante para o negócio: dos casos que deveriam virar alerta, quantos viraram? */
  alerta: { revocacao: number; precisao: number; perdidos: string[] };
  /** matriz[esperado][obtido] = quantidade. "falha" = sem resposta válida. */
  matriz: Record<string, Record<string, number>>;
  erros: { id: string; campo: keyof Rotulo | "falha"; esperado: string; obtido: string }[];
}

const div = (a: number, b: number) => (b === 0 ? 0 : a / b);
const arred = (n: number) => Math.round(n * 1000) / 1000;

export function avaliar(casos: CasoAvaliado[]): Resultado {
  const total = casos.length;
  const ok = { categoria: 0, prioridade: 0, precisa_humano: 0, tudo_certo: 0 };
  const matriz: Resultado["matriz"] = {};
  const erros: Resultado["erros"] = [];
  let alertaEsperado = 0;
  let alertaPrevisto = 0;
  let alertaAcerto = 0;
  const perdidos: string[] = [];

  for (const c of casos) {
    const obtidoCat = c.obtido?.categoria ?? "falha";
    matriz[c.esperado.categoria] ??= {};
    matriz[c.esperado.categoria][obtidoCat] = (matriz[c.esperado.categoria][obtidoCat] ?? 0) + 1;

    const deveAlertar = geraAlerta(c.esperado);
    const alertou = c.obtido ? geraAlerta(c.obtido) : false;
    if (deveAlertar) alertaEsperado++;
    if (alertou) alertaPrevisto++;
    if (deveAlertar && alertou) alertaAcerto++;
    if (deveAlertar && !alertou) perdidos.push(c.id);

    if (!c.obtido) {
      erros.push({ id: c.id, campo: "falha", esperado: c.esperado.categoria, obtido: c.falha ?? "sem resposta" });
      continue;
    }
    let tudo = true;
    for (const campo of ["categoria", "prioridade", "precisa_humano"] as const) {
      if (c.obtido[campo] === c.esperado[campo]) ok[campo]++;
      else {
        tudo = false;
        erros.push({ id: c.id, campo, esperado: String(c.esperado[campo]), obtido: String(c.obtido[campo]) });
      }
    }
    if (tudo) ok.tudo_certo++;
  }

  const porCategoria: Resultado["porCategoria"] = {};
  for (const cat of CATEGORIAS) {
    const vp = casos.filter((c) => c.esperado.categoria === cat && c.obtido?.categoria === cat).length;
    const previstos = casos.filter((c) => c.obtido?.categoria === cat).length;
    const suporte = casos.filter((c) => c.esperado.categoria === cat).length;
    if (suporte === 0 && previstos === 0) continue;
    const precisao = div(vp, previstos);
    const revocacao = div(vp, suporte);
    porCategoria[cat] = { precisao: arred(precisao), revocacao: arred(revocacao), f1: arred(div(2 * precisao * revocacao, precisao + revocacao)), suporte };
  }
  const comSuporte = Object.values(porCategoria).filter((m) => m.suporte > 0);

  return {
    total,
    falhas: casos.filter((c) => !c.obtido).length,
    acuracia: {
      categoria: arred(div(ok.categoria, total)),
      prioridade: arred(div(ok.prioridade, total)),
      precisa_humano: arred(div(ok.precisa_humano, total)),
      tudo_certo: arred(div(ok.tudo_certo, total)),
    },
    porCategoria,
    f1Macro: arred(div(comSuporte.reduce((s, m) => s + m.f1, 0), comSuporte.length)),
    alerta: { revocacao: arred(div(alertaAcerto, alertaEsperado)), precisao: arred(div(alertaAcerto, alertaPrevisto)), perdidos },
    matriz,
    erros,
  };
}

export interface Rodada {
  quando: string;
  modelo: string;
  versaoPrompt: string;
  custoUsd: number | null;
  duracaoMs: number;
  resultado: Resultado;
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const delta = (a: number, b?: number) => {
  if (b === undefined) return "";
  const d = (a - b) * 100;
  if (Math.abs(d) < 0.05) return " (=)";
  return ` (${d > 0 ? "+" : ""}${d.toFixed(1)} p.p.)`;
};

/** Relatório em Markdown. Com a rodada anterior, mostra quanto cada métrica subiu ou caiu. */
export function relatorioMarkdown(atual: Rodada, anterior?: Rodada): string {
  const r = atual.resultado;
  const a = anterior?.resultado;
  const linhas = [
    `# Avaliação do classificador`,
    ``,
    `- Quando: ${atual.quando}`,
    `- Modelo: \`${atual.modelo}\` · prompt \`${atual.versaoPrompt}\``,
    `- Casos: ${r.total} (falhas de chamada/formato: ${r.falhas})`,
    `- Custo estimado: ${atual.custoUsd === null ? "?" : `US$ ${atual.custoUsd.toFixed(4)}`} · duração ${(atual.duracaoMs / 1000).toFixed(1)} s`,
    anterior ? `- Comparado com: ${anterior.quando} (\`${anterior.modelo}\` · prompt \`${anterior.versaoPrompt}\`)` : `- Primeira rodada: nada para comparar.`,
    ``,
    `| Métrica | Valor |`,
    `| --- | --- |`,
    `| Acurácia da categoria | ${pct(r.acuracia.categoria)}${delta(r.acuracia.categoria, a?.acuracia.categoria)} |`,
    `| Acurácia da prioridade | ${pct(r.acuracia.prioridade)}${delta(r.acuracia.prioridade, a?.acuracia.prioridade)} |`,
    `| Acurácia de "precisa de pessoa" | ${pct(r.acuracia.precisa_humano)}${delta(r.acuracia.precisa_humano, a?.acuracia.precisa_humano)} |`,
    `| Tudo certo (3 campos) | ${pct(r.acuracia.tudo_certo)}${delta(r.acuracia.tudo_certo, a?.acuracia.tudo_certo)} |`,
    `| F1 macro (categorias) | ${pct(r.f1Macro)}${delta(r.f1Macro, a?.f1Macro)} |`,
    `| **Alertas encontrados (revocação)** | **${pct(r.alerta.revocacao)}**${delta(r.alerta.revocacao, a?.alerta.revocacao)} |`,
    `| Alertas corretos (precisão) | ${pct(r.alerta.precisao)}${delta(r.alerta.precisao, a?.alerta.precisao)} |`,
    ``,
    `## Por categoria`,
    ``,
    `| Categoria | Precisão | Revocação | F1 | Casos |`,
    `| --- | --- | --- | --- | --- |`,
    ...Object.entries(r.porCategoria).map(([c, m]) => `| ${c} | ${pct(m.precisao)} | ${pct(m.revocacao)} | ${pct(m.f1)} | ${m.suporte} |`),
    ``,
    `## Matriz de confusão (linha = gabarito, coluna = IA)`,
    ``,
  ];
  const colunas = [...new Set(Object.values(r.matriz).flatMap((l) => Object.keys(l)))].sort();
  linhas.push(`| | ${colunas.join(" | ")} |`, `| --- | ${colunas.map(() => "---").join(" | ")} |`);
  for (const [esperado, linha] of Object.entries(r.matriz).sort()) {
    linhas.push(`| **${esperado}** | ${colunas.map((c) => linha[c] ?? "·").join(" | ")} |`);
  }
  linhas.push(``, `## Erros (${r.erros.length})`, ``);
  if (r.alerta.perdidos.length) linhas.push(`Alertas perdidos (deviam avisar a equipe e não avisaram): ${r.alerta.perdidos.join(", ")}`, ``);
  if (r.erros.length === 0) linhas.push(`Nenhum.`);
  else {
    linhas.push(`| Caso | Campo | Gabarito | IA |`, `| --- | --- | --- | --- |`);
    for (const e of r.erros) linhas.push(`| ${e.id} | ${e.campo} | ${e.esperado} | ${e.obtido} |`);
  }
  return linhas.join("\n") + "\n";
}
