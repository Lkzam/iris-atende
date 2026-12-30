import { describe, expect, it } from "vitest";
import { lerVagas, textoVagas } from "@/lib/agenda/vagas";

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};

describe("limite por horário no formulário", () => {
  it("caixinha desmarcada = sem limite especial, mesmo com número", () => {
    expect(lerVagas(form({}))).toBeNull();
    expect(lerVagas(form({ vagas: "5" }))).toBeNull();
  });
  it("lê o limite e recusa valor fora da faixa", () => {
    expect(lerVagas(form({ varios: "on", vagas: "5" }))).toBe(5);
    for (const vagas of ["", "1", "101", "2.5", "abc"]) expect(() => lerVagas(form({ varios: "on", vagas }))).toThrow();
  });
  it("texto da tabela", () => {
    expect(textoVagas(null)).toBe("1 por profissional");
    expect(textoVagas(5)).toBe("Até 5");
  });
});
