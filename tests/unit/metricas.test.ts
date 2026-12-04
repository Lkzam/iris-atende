import { describe, expect, it } from "vitest";
import { avaliar, relatorioMarkdown, type CasoAvaliado, type Rodada } from "@/lib/avaliacao/metricas";

const r = (categoria: string, prioridade: string, precisa_humano: boolean) =>
  ({ categoria, prioridade, precisa_humano }) as CasoAvaliado["esperado"];

const casos: CasoAvaliado[] = [
  { id: "1", esperado: r("financeiro", "alta", true), obtido: r("financeiro", "alta", true) },
  { id: "2", esperado: r("financeiro", "alta", true), obtido: r("duvida", "baixa", false) }, // alerta perdido
  { id: "3", esperado: r("duvida", "baixa", false), obtido: r("duvida", "baixa", false) },
  { id: "4", esperado: r("duvida", "baixa", false), obtido: r("duvida", "media", true) }, // alarme falso
  { id: "5", esperado: r("agendamento", "baixa", false), obtido: null, falha: "HTTP 529" },
];

describe("métricas da avaliação", () => {
  const res = avaliar(casos);

  it("acurácia por campo; falha conta como erro", () => {
    expect(res.total).toBe(5);
    expect(res.falhas).toBe(1);
    expect(res.acuracia.categoria).toBe(0.6); // 1, 3, 4
    expect(res.acuracia.prioridade).toBe(0.4); // 1, 3
    expect(res.acuracia.tudo_certo).toBe(0.4);
  });

  it("precisão, revocação e F1 por categoria", () => {
    expect(res.porCategoria.financeiro).toEqual({ precisao: 1, revocacao: 0.5, f1: 0.667, suporte: 2 });
    expect(res.porCategoria.duvida).toEqual({ precisao: 0.667, revocacao: 1, f1: 0.8, suporte: 2 });
    expect(res.porCategoria.agendamento.revocacao).toBe(0);
  });

  it("alertas: mede os perdidos (o erro mais caro) e os falsos", () => {
    expect(res.alerta.perdidos).toEqual(["2"]);
    expect(res.alerta.revocacao).toBe(0.5);
    expect(res.alerta.precisao).toBe(0.5);
  });

  it("matriz de confusão registra falha como coluna própria", () => {
    expect(res.matriz.financeiro).toEqual({ financeiro: 1, duvida: 1 });
    expect(res.matriz.agendamento).toEqual({ falha: 1 });
  });

  it("relatório compara com a rodada anterior", () => {
    const rodada = (resultado = res): Rodada => ({ quando: "x", modelo: "m", versaoPrompt: "v1", custoUsd: 0.01, duracaoMs: 1000, resultado });
    const melhor = avaliar(casos.map((c) => ({ ...c, obtido: c.esperado })));
    const md = relatorioMarkdown(rodada(melhor), rodada());
    expect(md).toContain("| Acurácia da categoria | 100.0% (+40.0 p.p.) |");
    expect(md).toContain("Nenhum.");
  });
});
