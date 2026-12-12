import { describe, expect, it } from "vitest";
import { opcoesDeHora, turnosDoFormulario } from "@/lib/horarios/turnos";
import { noitesFechadas } from "@/lib/fechamentos";

const form = (campos: Record<string, string>) => ({ get: (n: string) => campos[n] ?? null });

describe("turnos de horário escolhidos em lista", () => {
  it("lista de 15 em 15 e guarda horário antigo fora da grade", () => {
    const o = opcoesDeHora(["12:10"]);
    expect(o[0]).toBe("00:00");
    expect(o).toContain("23:45");
    expect(o).toContain("12:10");
    expect(o.length).toBe(97);
  });

  it("dia sem turno é fechado; dois turnos ficam em ordem", () => {
    const { porDia, diasComErro } = turnosDoFormulario(
      form({ dia_1_0_de: "19:00", dia_1_0_ate: "22:00", dia_1_1_de: "12:00", dia_1_1_ate: "14:30" }),
    );
    expect(diasComErro).toEqual([]);
    expect(porDia.get(1)).toEqual([
      { inicio: "12:00", fim: "14:30" },
      { inicio: "19:00", fim: "22:00" },
    ]);
    expect(porDia.get(3)).toEqual([]);
  });

  it("recusa turno pela metade, fim antes do início e turnos que se cruzam", () => {
    expect(turnosDoFormulario(form({ dia_2_0_de: "12:00" })).diasComErro).toEqual([2]);
    expect(turnosDoFormulario(form({ dia_3_0_de: "15:00", dia_3_0_ate: "12:00" })).diasComErro).toEqual([3]);
    expect(
      turnosDoFormulario(form({ dia_4_0_de: "12:00", dia_4_0_ate: "15:00", dia_4_1_de: "14:00", dia_4_1_ate: "18:00" })).diasComErro,
    ).toEqual([4]);
  });
});

describe("noites fechadas da pousada", () => {
  const fuso = "America/Sao_Paulo";
  const natal = { inicio: new Date("2027-12-25T03:00:00Z"), fim: new Date("2027-12-26T03:00:00Z") }; // 25/12 o dia todo, em Brasília
  it("fecha só a noite do dia fechado; quem sai no dia fechado não é afetado", () => {
    expect(noitesFechadas([natal], "2027-12-23", "2027-12-27", fuso)).toEqual(["2027-12-25"]);
    expect(noitesFechadas([natal], "2027-12-23", "2027-12-25", fuso)).toEqual([]);
    expect(noitesFechadas([natal], "2027-12-26", "2027-12-28", fuso)).toEqual([]);
  });
});
