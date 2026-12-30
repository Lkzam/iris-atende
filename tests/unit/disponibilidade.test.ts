import { describe, expect, it } from "vitest";
import { formatarHorario, horariosLivresNoDia, localParaData, picoNoPeriodo } from "@/lib/agenda/disponibilidade";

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

describe("serviço com vagas no mesmo horário", () => {
  const de = (a: string, b: string) => ({ inicio: localParaData(`2027-01-11T${a}`, FUSO)!, fim: localParaData(`2027-01-11T${b}`, FUSO)! });

  it("o horário só some quando enche", () => {
    const um = [de("10:00", "11:00")];
    expect(horas(horariosLivresNoDia({ ...base, vagas: { limite: 2, marcados: um } }))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
    expect(horas(horariosLivresNoDia({ ...base, vagas: { limite: 2, marcados: [...um, ...um] } }))).toEqual(["09:00", "11:00"]);
  });

  it("bloqueio ou outro serviço fecha o horário mesmo com vaga", () => {
    const p = { ...base, ocupados: [de("10:00", "11:00")], vagas: { limite: 5, marcados: [] } };
    expect(horas(horariosLivresNoDia(p))).toEqual(["09:00", "11:00"]);
  });

  it("conta o pico: dois seguidos não são dois ao mesmo tempo", () => {
    const { inicio, fim } = de("10:00", "11:00");
    expect(picoNoPeriodo(inicio, fim, [de("10:00", "10:30"), de("10:30", "11:00")])).toBe(1);
    expect(picoNoPeriodo(inicio, fim, [de("09:30", "10:31"), de("10:30", "11:30")])).toBe(2);
    expect(picoNoPeriodo(inicio, fim, [de("09:00", "10:00"), de("11:00", "12:00")])).toBe(0);
  });
});
