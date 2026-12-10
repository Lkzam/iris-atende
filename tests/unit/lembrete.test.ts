import { describe, expect, it } from "vitest";
import { diaRelativo, horarioDeMandarLembrete, textoDoLembrete } from "@/lib/atendimento/lembrete";

const fuso = "America/Sao_Paulo";
// 10/12/2026 (quinta) 10:00 em Brasília = 13:00 UTC
const agora = new Date("2026-12-10T13:00:00Z");

describe("horarioDeMandarLembrete", () => {
  it("só das 7h às 21h no fuso da empresa", () => {
    expect(horarioDeMandarLembrete(new Date("2026-12-10T09:59:00Z"), fuso)).toBe(false); // 06:59
    expect(horarioDeMandarLembrete(new Date("2026-12-10T10:00:00Z"), fuso)).toBe(true); // 07:00
    expect(horarioDeMandarLembrete(new Date("2026-12-10T23:59:00Z"), fuso)).toBe(true); // 20:59
    expect(horarioDeMandarLembrete(new Date("2026-12-11T00:00:00Z"), fuso)).toBe(false); // 21:00
  });
});

describe("diaRelativo", () => {
  it("hoje, amanhã ou o dia da semana com a data", () => {
    expect(diaRelativo(new Date("2026-12-10T20:00:00Z"), agora, fuso)).toBe("hoje");
    expect(diaRelativo(new Date("2026-12-11T13:00:00Z"), agora, fuso)).toBe("amanhã");
    expect(diaRelativo(new Date("2026-12-12T13:00:00Z"), agora, fuso)).toBe("sábado (12/12)");
  });
  it("vale o dia no fuso da empresa (23h de Brasília ainda é hoje)", () => {
    expect(diaRelativo(new Date("2026-12-11T02:00:00Z"), agora, fuso)).toBe("hoje");
  });
});

it("texto do lembrete: primeiro nome, serviço, profissional, dia e hora locais", () => {
  const t = textoDoLembrete({
    cliente: "Ana Paula Souza",
    servico: "Corte",
    profissional: "Bia",
    inicio: new Date("2026-12-11T17:30:00Z"),
    agora,
    fuso,
    empresa: "Salão Bella",
  });
  expect(t).toContain("Olá, Ana!");
  expect(t).toContain("*Corte* com Bia, amanhã às *14:30*");
  expect(t).toContain("Salão Bella");
  expect(t).toContain("Mensagem automática");
});

it("sem nome do cliente: cumprimenta sem nome", () => {
  const t = textoDoLembrete({ cliente: null, servico: "Corte", profissional: "Bia", inicio: agora, agora, fuso, empresa: "X" });
  expect(t.startsWith("Olá! 👋")).toBe(true);
});
