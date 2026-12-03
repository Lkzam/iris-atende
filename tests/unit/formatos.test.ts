import { describe, expect, it } from "vitest";
import { formatarPreco, lerPeriodo } from "@/lib/atendimento/formatos";

describe("formatos", () => {
  it("preço", () => {
    expect(formatarPreco("fixo", 5000)).toMatch(/R\$\s?50,00/);
    expect(formatarPreco("a_partir_de", 8000)).toMatch(/^a partir de R\$\s?80,00$/);
    expect(formatarPreco("sob_orcamento", null)).toBe("sob orçamento");
  });

  it("lê o período que o Postgres devolve", () => {
    const p = lerPeriodo('["2027-01-10 13:00:00+00","2027-01-10 14:00:00+00")');
    expect(p.inicio.toISOString()).toBe("2027-01-10T13:00:00.000Z");
    expect(p.fim.toISOString()).toBe("2027-01-10T14:00:00.000Z");
  });
});
