import { describe, expect, it } from "vitest";
import { normalizarTelefone, ocorrencias, variantesDoTelefone, MAXIMO_VEZES } from "@/lib/agenda/manual";

describe("normalizarTelefone", () => {
  it("põe o 55 em número do Brasil sem DDI", () => {
    expect(normalizarTelefone("(11) 98765-4321")).toBe("5511987654321");
    expect(normalizarTelefone("11 3456-7890")).toBe("551134567890");
  });
  it("mantém número que já tem DDI e tira zero da frente", () => {
    expect(normalizarTelefone("+55 11 98765-4321")).toBe("5511987654321");
    expect(normalizarTelefone("011987654321")).toBe("5511987654321");
  });
  it("recusa o que não é telefone", () => {
    expect(normalizarTelefone("abc")).toBeNull();
    expect(normalizarTelefone("123")).toBeNull();
  });
});

describe("variantesDoTelefone", () => {
  it("celular com e sem o 9", () => {
    expect(variantesDoTelefone("5511987654321")).toEqual(["5511987654321", "551187654321"]);
    expect(variantesDoTelefone("551187654321")).toEqual(["551187654321", "5511987654321"]);
  });
  it("fixo e estrangeiro ficam como estão", () => {
    expect(variantesDoTelefone("551134567890")).toEqual(["551134567890"]);
    expect(variantesDoTelefone("14155550123")).toEqual(["14155550123"]);
  });
});

describe("ocorrencias", () => {
  const base = { data: "2026-12-17", hora: "14:30", fuso: "America/Sao_Paulo" };
  it("sem repetição é uma só, na hora local da empresa", () => {
    const r = ocorrencias({ ...base, repeticao: "nao", vezes: 10 })!;
    expect(r).toHaveLength(1);
    expect(r[0].toISOString()).toBe("2026-12-17T17:30:00.000Z");
  });
  it("toda semana, mesma hora", () => {
    const r = ocorrencias({ ...base, repeticao: "semanal", vezes: 3 })!;
    expect(r.map((d) => d.toISOString())).toEqual([
      "2026-12-17T17:30:00.000Z",
      "2026-12-24T17:30:00.000Z",
      "2026-12-31T17:30:00.000Z",
    ]);
  });
  it("a cada 2 e 4 semanas", () => {
    expect(ocorrencias({ ...base, repeticao: "quinzenal", vezes: 2 })![1].toISOString()).toBe("2026-12-31T17:30:00.000Z");
    expect(ocorrencias({ ...base, repeticao: "mensal4", vezes: 2 })![1].toISOString()).toBe("2027-01-14T17:30:00.000Z");
  });
  it("limita o número de vezes", () => {
    expect(ocorrencias({ ...base, repeticao: "semanal", vezes: 999 })).toHaveLength(MAXIMO_VEZES);
    expect(ocorrencias({ ...base, repeticao: "semanal", vezes: 0 })).toHaveLength(1);
  });
  it("data ou hora inválida", () => {
    expect(ocorrencias({ ...base, data: "2026-02-31", repeticao: "nao", vezes: 1 })).toBeNull();
    expect(ocorrencias({ ...base, hora: "25:00", repeticao: "nao", vezes: 1 })).toBeNull();
  });
});
