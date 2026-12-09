import { describe, expect, it } from "vitest";
import { mesDeBrasilia, proximaVirada, situacaoDoTeto } from "@/lib/assinatura/teto";

describe("teto de gasto de IA", () => {
  it("abaixo de 80%: nada", () => {
    expect(situacaoDoTeto(5, 12)).toMatchObject({ pct: 41, perto: false, estourado: false });
  });
  it("de 80% a 99%: perto", () => {
    expect(situacaoDoTeto(10, 12)).toMatchObject({ pct: 83, perto: true, estourado: false });
  });
  it("chegou no teto: estourado (e não é mais 'perto')", () => {
    expect(situacaoDoTeto(12, 12)).toMatchObject({ estourado: true, perto: false });
    expect(situacaoDoTeto(12.4, 12).estourado).toBe(true);
  });
  it("teto inválido (0) não bloqueia ninguém", () => {
    expect(situacaoDoTeto(999, 0)).toMatchObject({ estourado: false, pct: 0 });
  });
  it("o mês vira no horário de Brasília, não em UTC", () => {
    // 01/01 01:00 UTC = 31/12 22:00 em Brasília: ainda é dezembro
    expect(mesDeBrasilia(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12");
    expect(mesDeBrasilia(new Date("2027-01-01T03:00:00Z"))).toBe("2027-01");
    expect(proximaVirada(new Date("2026-12-20T12:00:00Z")).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});
