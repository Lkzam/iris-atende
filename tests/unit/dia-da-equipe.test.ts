import { describe, expect, it } from "vitest";
import { montarDiaDaEquipe, primeiroNome, saudacaoDoHorario } from "@/lib/agenda/dia-da-equipe";

const FUSO = "America/Sao_Paulo";
// 2027-01-11 é uma segunda-feira. São Paulo = UTC-3.
const sp = (hora: string) => new Date(`2027-01-11T${hora}:00-03:00`);

const base = {
  fuso: FUSO,
  profissionais: [
    { id: "ana", nome: "Ana" },
    { id: "bia", nome: "Bia" },
  ],
  horarios: [
    { profissional_id: "ana", dia_semana: 1, inicio: "13:00:00", fim: "18:00:00" },
    { profissional_id: "ana", dia_semana: 1, inicio: "09:00:00", fim: "12:00:00" },
    { profissional_id: "ana", dia_semana: 2, inicio: "09:00:00", fim: "18:00:00" },
  ],
  bloqueios: [],
  agendamentos: [
    { id: "a1", profissional_id: "ana", inicio: sp("09:00"), fim: sp("10:00"), status: "confirmado", cliente: "Luis Felipe Souza", servico: "Corte" },
    { id: "a2", profissional_id: "ana", inicio: sp("10:30"), fim: sp("11:30"), status: "confirmado", cliente: null, servico: "Barba" },
    { id: "a3", profissional_id: "ana", inicio: sp("14:00"), fim: sp("15:00"), status: "cancelado", cliente: "Zé", servico: "Corte" },
    // de outro dia: não aparece
    { id: "a4", profissional_id: "ana", inicio: new Date("2027-01-12T12:00:00Z"), fim: new Date("2027-01-12T13:00:00Z"), status: "confirmado", cliente: "X", servico: "Corte" },
  ],
};

describe("tela da equipe", () => {
  it("mostra só o primeiro nome e nunca o telefone", () => {
    expect(primeiroNome("  Luis Felipe Souza ")).toBe("Luis");
    expect(primeiroNome(null)).toBe("Cliente");
  });

  it("cumprimenta conforme a hora", () => {
    expect(saudacaoDoHorario(8)).toBe("Bom dia, time!");
    expect(saudacaoDoHorario(14)).toBe("Boa tarde, time!");
    expect(saudacaoDoHorario(20)).toBe("Boa noite, time!");
  });

  it("monta o dia no fuso da empresa, com quem está atendendo agora", () => {
    const dia = montarDiaDaEquipe({ ...base, agora: sp("09:30") });
    expect(dia.saudacao).toBe("Bom dia, time!");
    expect(dia.data).toContain("11 de janeiro");
    const ana = dia.colunas.find((c) => c.id === "ana")!;
    expect(ana.expediente).toBe("09:00–12:00 · 13:00–18:00");
    expect(ana.itens.map((i) => i.id)).toEqual(["a1", "a2"]); // sem cancelado nem outro dia
    expect(ana.itens[0]).toMatchObject({ titulo: "Luis", horario: "09:00–10:00", estado: "agora" });
    expect(ana.itens[0].progresso).toBeCloseTo(0.5);
    expect(ana.situacao).toEqual({ tipo: "atendendo", texto: "Atendendo Luis até 10:00" });
    expect(dia.totalAtendimentos).toBe(2);
    expect(dia.restantes).toBe(2);
  });

  it("vários ao mesmo tempo: mostra quantos e até quando", () => {
    const junto = { ...base.agendamentos[0], id: "a5", inicio: sp("09:15"), fim: sp("10:15") };
    const dia = montarDiaDaEquipe({ ...base, agendamentos: [...base.agendamentos, junto], agora: sp("09:30") });
    expect(dia.colunas[0].situacao).toEqual({ tipo: "atendendo", texto: "Atendendo 2 clientes até 10:15" });
  });

  it("diz quando o próximo começa e quem está de folga (folga vai para o fim)", () => {
    const dia = montarDiaDaEquipe({ ...base, agora: sp("10:05") });
    expect(dia.colunas.map((c) => c.id)).toEqual(["ana", "bia"]);
    expect(dia.colunas[0].situacao).toEqual({ tipo: "livre", texto: "Livre · próximo em 25 min" });
    expect(dia.colunas[1].situacao.tipo).toBe("folga");
    expect(dia.restantes).toBe(1);
  });

  it("bloqueio da empresa toda aparece para todos, e dia inteiro vira folga", () => {
    const almoco = { id: "b1", profissional_id: null, inicio: sp("12:00"), fim: sp("13:00"), motivo: "Almoço" };
    const dia = montarDiaDaEquipe({ ...base, bloqueios: [almoco], agora: sp("12:10") });
    const ana = dia.colunas.find((c) => c.id === "ana")!;
    expect(ana.situacao).toEqual({ tipo: "bloqueado", texto: "Almoço até 13:00" });

    const feriado = { id: "b2", profissional_id: "ana", inicio: sp("00:00"), fim: new Date("2027-01-12T03:00:00Z"), motivo: "Feriado" };
    const dia2 = montarDiaDaEquipe({ ...base, agendamentos: [], bloqueios: [feriado], agora: sp("09:00") });
    expect(dia2.colunas.find((c) => c.id === "ana")!.situacao.tipo).toBe("folga");
  });

  it("encerra o dia depois do expediente", () => {
    const dia = montarDiaDaEquipe({ ...base, agora: sp("18:30") });
    expect(dia.colunas.find((c) => c.id === "ana")!.situacao).toEqual({ tipo: "encerrado", texto: "Dia encerrado" });
    expect(dia.restantes).toBe(0);
  });
});
