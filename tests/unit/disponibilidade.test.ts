import { describe, expect, it } from "vitest";
import { formatarHorario, horariosLivresNoDia, localParaData } from "@/lib/agenda/disponibilidade";

const FUSO = "America/Sao_Paulo";
// 2027-01-11 é uma segunda-feira.
const base = {
  fuso: FUSO,
  data: "2027-01-11",
  duracaoMin: 60,
  intervaloMin: 30,
  expediente: [{ diaSemana: 1, inicio: "09:00", fim: "12:00" }],
  ocupados: [],
  agora: new Date("2027-01-01T12:00:00Z"),
  antecedenciaMinHoras: 2,
};
const horas = (lista: Date[]) => lista.map((d) => formatarHorario(d, FUSO));

describe("horários livres", () => {
  it("gera horários dentro do expediente, sem passar do fechamento", () => {
    expect(horas(horariosLivresNoDia(base))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("dia sem expediente não tem horário", () => {
    expect(horariosLivresNoDia({ ...base, data: "2027-01-10" })).toEqual([]); // domingo
  });

  it("tira o que sobrepõe agendamentos, bloqueios e eventos do Google", () => {
    const ocupados = [{ inicio: localParaData("2027-01-11T10:00", FUSO)!, fim: localParaData("2027-01-11T11:00", FUSO)! }];
    expect(horas(horariosLivresNoDia({ ...base, ocupados }))).toEqual(["09:00", "11:00"]);
  });

  it("respeita a antecedência mínima", () => {
    const agora = localParaData("2027-01-11T08:00", FUSO)!;
    expect(horas(horariosLivresNoDia({ ...base, agora }))).toEqual(["10:00", "10:30", "11:00"]);
  });

  it("aceita expediente partido (almoço)", () => {
    const expediente = [
      { diaSemana: 1, inicio: "09:00", fim: "10:00" },
      { diaSemana: 1, inicio: "14:00", fim: "15:30" },
    ];
    expect(horas(horariosLivresNoDia({ ...base, expediente }))).toEqual(["09:00", "14:00", "14:30"]);
  });
});
