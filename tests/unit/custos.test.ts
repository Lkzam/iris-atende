import { describe, expect, it } from "vitest";
import { custoUsd, lerUso, somarPorModelo } from "@/lib/agente/custos";

describe("custo da IA", () => {
  it("lê o usage da API e trata campos ausentes como zero", () => {
    expect(lerUso("claude-haiku-5-5", { input_tokens: 10, output_tokens: 5 })).toEqual({
      modelo: "claude-haiku-5-5",
      entrada: 10,
      saida: 5,
      cacheEscrita: 0,
      cacheLeitura: 0,
    });
    expect(lerUso("x", undefined).entrada).toBe(0);
  });

  it("calcula pelo preço do modelo (entrada, saída, cache)", () => {
    // Haiku 5.5: 1M entrada = 0,10; 1M saída = 0,50; 1M escrita de cache = 0,125; 1M leitura = 0,01
    const u = { modelo: "claude-haiku-5-5", entrada: 1e6, saida: 1e6, cacheEscrita: 1e6, cacheLeitura: 1e6 };
    expect(custoUsd(u)).toBeCloseTo(0.1 + 0.5 + 0.125 + 0.01, 6);
    expect(custoUsd({ ...u, modelo: "claude-opus-5-5", cacheEscrita: 0, cacheLeitura: 0 })).toBeCloseTo(24, 6);
  });

  it("modelo fora da tabela não inventa preço", () => {
    expect(custoUsd({ modelo: "outro", entrada: 1, saida: 1, cacheEscrita: 0, cacheLeitura: 0 })).toBeNull();
  });

  it("soma as chamadas por modelo", () => {
    const r = somarPorModelo([
      lerUso("a", { input_tokens: 1, output_tokens: 2 }),
      lerUso("a", { input_tokens: 3, output_tokens: 4, cache_read_input_tokens: 5 }),
      lerUso("b", { input_tokens: 7 }),
    ]);
    expect(r).toEqual([
      { modelo: "a", entrada: 4, saida: 6, cacheEscrita: 0, cacheLeitura: 5 },
      { modelo: "b", entrada: 7, saida: 0, cacheEscrita: 0, cacheLeitura: 0 },
    ]);
  });
});
