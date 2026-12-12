import { describe, expect, it } from "vitest";
import { horariosDoDia, horariosLivres, lerFaixas, mesaLivre, problemaDoPedido, REGRAS_MESA_PADRAO } from "@/lib/mesas/regras";

const FUSO = "America/Sao_Paulo";
const d = (s: string) => new Date(s);
const mesas = [
  { id: "m4", lugares: 4, quantidade: 1 },
  { id: "m2", lugares: 2, quantidade: 2 },
];
// 2027-06-10 é quinta (dia 4)
const horarios = [
  { dia_semana: 4, inicio: "12:00", fim: "13:00" },
  { dia_semana: 4, inicio: "19:00:00", fim: "20:00:00" },
];

describe("faixas de horário", () => {
  it("lê o texto do painel e ignora o que não entende", () => {
    expect(lerFaixas("12:00-14:30, 19:00 - 22:00, besteira, 23:00-22:00")).toEqual([
      { inicio: "12:00", fim: "14:30" },
      { inicio: "19:00", fim: "22:00" },
    ]);
  });

  it("gera os inícios de 30 em 30 incluindo o último", () => {
    const h = horariosDoDia("2027-06-10", horarios, 30, FUSO).map((t) => t.toFormat("HH:mm"));
    expect(h).toEqual(["12:00", "12:30", "13:00", "19:00", "19:30", "20:00"]);
    expect(horariosDoDia("2027-06-11", horarios, 30, FUSO)).toEqual([]); // sexta não tem faixa
  });
});

describe("escolha da mesa", () => {
  it("menor mesa que cabe; lotou, vai para a maior; nunca coloca 3 na de 2", () => {
    const ini = d("2027-06-10T19:00:00-03:00");
    const fim = d("2027-06-10T21:00:00-03:00");
    expect(mesaLivre(mesas, [], 2, ini, fim)?.id).toBe("m2");
    const duasDe2 = [
      { mesa_id: "m2", inicio: ini, fim },
      { mesa_id: "m2", inicio: ini, fim },
    ];
    expect(mesaLivre(mesas, duasDe2, 2, ini, fim)?.id).toBe("m4");
    expect(mesaLivre(mesas, [], 3, ini, fim)?.id).toBe("m4");
    expect(mesaLivre(mesas, [...duasDe2, { mesa_id: "m4", inicio: ini, fim }], 2, ini, fim)).toBeNull();
  });
});

describe("horários livres", () => {
  const base = {
    data: "2027-06-10",
    horarios,
    mesas,
    fechados: [],
    regras: REGRAS_MESA_PADRAO,
    agora: d("2027-06-01T10:00:00-03:00"),
    fuso: FUSO,
  };

  it("tira os horários em que a mesa de 4 está ocupada (contando as 2 h)", () => {
    const reservas = [{ mesa_id: "m4", inicio: d("2027-06-10T19:00:00-03:00"), fim: d("2027-06-10T21:00:00-03:00") }];
    const livres = horariosLivres({ ...base, pessoas: 4, reservas }).map((t) => t.toFormat("HH:mm"));
    expect(livres).toEqual(["12:00", "12:30", "13:00"]);
  });

  it("respeita a antecedência mínima e restaurante fechado", () => {
    const agora = d("2027-06-10T11:45:00-03:00"); // antecedência 1 h → a partir de 12:45
    expect(horariosLivres({ ...base, agora, pessoas: 2, reservas: [] }).map((t) => t.toFormat("HH:mm"))[0]).toBe("13:00");
    const fechados = [{ inicio: d("2027-06-10T00:00:00-03:00"), fim: d("2027-06-11T00:00:00-03:00") }];
    expect(horariosLivres({ ...base, fechados, pessoas: 2, reservas: [] })).toEqual([]);
  });
});

describe("pedido", () => {
  it("grupo acima do limite vai para a equipe; grupo sem mesa também", () => {
    expect(problemaDoPedido(12, mesas, REGRAS_MESA_PADRAO)).toContain("chamar_atendente");
    expect(problemaDoPedido(6, mesas, REGRAS_MESA_PADRAO)).toContain("Nenhuma mesa");
    expect(problemaDoPedido(4, mesas, REGRAS_MESA_PADRAO)).toBeNull();
  });
});
