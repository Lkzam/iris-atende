import { describe, expect, it } from "vitest";
import {
  noitesDaReserva,
  noitesEntre,
  ocupacaoPorDia,
  prazoDoSinal,
  problemaDasDatas,
  REGRAS_PADRAO,
  vagasNoPeriodo,
  valoresDaReserva,
} from "@/lib/reservas/regras";

describe("noites", () => {
  it("conta as noites sem o dia da saída", () => {
    expect(noitesEntre("2027-05-10", "2027-05-12")).toBe(2);
    expect(noitesDaReserva("2027-05-10", "2027-05-12")).toEqual(["2027-05-10", "2027-05-11"]);
  });

  it("atravessa a virada do mês e do horário de verão sem errar", () => {
    expect(noitesEntre("2027-02-27", "2027-03-02")).toBe(3);
    expect(noitesDaReserva("2027-12-31", "2028-01-01")).toEqual(["2027-12-31"]);
  });
});

describe("datas da reserva", () => {
  const hoje = "2027-05-01";
  it("aceita datas certas", () => {
    expect(problemaDasDatas("2027-05-10", "2027-05-12", REGRAS_PADRAO, hoje)).toBeNull();
  });
  it("recusa entrada no passado, saída antes da entrada e formato errado", () => {
    expect(problemaDasDatas("2027-04-30", "2027-05-02", REGRAS_PADRAO, hoje)).toContain("passou");
    expect(problemaDasDatas("2027-05-10", "2027-05-10", REGRAS_PADRAO, hoje)).toContain("depois");
    expect(problemaDasDatas("10/05/2027", "2027-05-12", REGRAS_PADRAO, hoje)).toContain("inválidas");
  });
  it("aplica o mínimo e o máximo de noites e a janela", () => {
    const regras = { ...REGRAS_PADRAO, minNoites: 2, maxNoites: 5, janelaDias: 30 };
    expect(problemaDasDatas("2027-05-10", "2027-05-11", regras, hoje)).toContain("mínima");
    expect(problemaDasDatas("2027-05-10", "2027-05-20", regras, hoje)).toContain("máxima");
    expect(problemaDasDatas("2027-07-10", "2027-07-12", regras, hoje)).toContain("30 dias");
  });
});

describe("valores", () => {
  it("total = diária × noites; sinal arredonda para cima", () => {
    expect(valoresDaReserva(25000, 3, 0)).toEqual({ total: 75000, sinal: 0 });
    expect(valoresDaReserva(33333, 1, 50)).toEqual({ total: 33333, sinal: 16667 });
  });

  it("prazo do sinal não passa do check-in, mas dá pelo menos 30 minutos", () => {
    const agora = new Date("2027-05-10T12:00:00Z"); // 09:00 em São Paulo
    const longe = prazoDoSinal(agora, 24, "2027-05-20", "14:00", "America/Sao_Paulo");
    expect(longe.toISOString()).toBe("2027-05-11T12:00:00.000Z");
    const hoje = prazoDoSinal(agora, 24, "2027-05-10", "14:00", "America/Sao_Paulo");
    expect(hoje.toISOString()).toBe("2027-05-10T17:00:00.000Z");
    const tarde = prazoDoSinal(new Date("2027-05-10T18:00:00Z"), 24, "2027-05-10", "14:00", "America/Sao_Paulo");
    expect(tarde.toISOString()).toBe("2027-05-10T18:30:00.000Z");
  });
});

describe("ocupação", () => {
  const casal = { id: "casal", quantidade: 2 };
  const reservas = [
    { quarto_id: "casal", entrada: "2027-05-10", saida: "2027-05-12", status: "confirmada" },
    { quarto_id: "casal", entrada: "2027-05-11", saida: "2027-05-13", status: "aguardando_sinal" },
    { quarto_id: "casal", entrada: "2027-05-10", saida: "2027-05-13", status: "cancelada" },
  ];

  it("conta por dia e ignora canceladas", () => {
    const m = ocupacaoPorDia([casal], reservas, ["2027-05-10", "2027-05-11", "2027-05-12", "2027-05-13"]).get("casal")!;
    expect([...m.values()]).toEqual([1, 2, 1, 0]);
  });

  it("vagas no período = a menor sobra entre as noites", () => {
    expect(vagasNoPeriodo(casal, reservas, "2027-05-10", "2027-05-11")).toBe(1);
    expect(vagasNoPeriodo(casal, reservas, "2027-05-10", "2027-05-13")).toBe(0);
    expect(vagasNoPeriodo(casal, reservas, "2027-05-13", "2027-05-15")).toBe(2);
  });
});
