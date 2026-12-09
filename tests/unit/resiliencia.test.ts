import { describe, expect, it } from "vitest";
import { APIConnectionError, APIConnectionTimeoutError, APIError, RateLimitError } from "@anthropic-ai/sdk";
import { atrasoEmMinutos, desistirDoReenvio, ehFalhaDaIa, proximaTentativa, resumoDoErro } from "@/lib/atendimento/resiliencia";

const erroHttp = (status: number) => APIError.generate(status, { error: { message: "x" } }, "x", new Headers());

describe("o que conta como IA fora do ar", () => {
  it("rede, timeout, sobrecarga, limite e sem crédito: espera e tenta de novo", () => {
    expect(ehFalhaDaIa(new APIConnectionError({ message: "rede" }))).toBe(true);
    expect(ehFalhaDaIa(new APIConnectionTimeoutError())).toBe(true);
    expect(ehFalhaDaIa(erroHttp(429))).toBe(true);
    expect(erroHttp(429)).toBeInstanceOf(RateLimitError);
    for (const s of [401, 402, 500, 502, 503, 529]) expect(ehFalhaDaIa(erroHttp(s)), `HTTP ${s}`).toBe(true);
  });

  it("erro da própria requisição ou do código: não adianta repetir", () => {
    expect(ehFalhaDaIa(erroHttp(400))).toBe(false);
    expect(ehFalhaDaIa(erroHttp(404))).toBe(false);
    expect(ehFalhaDaIa(new TypeError("bug"))).toBe(false);
    expect(ehFalhaDaIa(null)).toBe(false);
    expect(ehFalhaDaIa("texto")).toBe(false);
  });
});

describe("espera entre tentativas", () => {
  const agora = new Date("2027-01-10T12:00:00Z");
  const minutos = (f: number) => (proximaTentativa(f, agora).getTime() - agora.getTime()) / 60_000;

  it("cresce 1, 2, 4, 8 e para em 15 minutos", () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(minutos)).toEqual([1, 2, 4, 8, 15, 15, 15]);
  });

  it("atraso em minutos inteiros, nunca negativo", () => {
    expect(atrasoEmMinutos(new Date("2027-01-10T11:47:30Z"), agora)).toBe(12);
    expect(atrasoEmMinutos(new Date("2027-01-10T12:01:00Z"), agora)).toBe(0);
  });

  it("resumo do erro curto e com o status", () => {
    expect(resumoDoErro(erroHttp(529))).toMatch(/^HTTP 529/);
    expect(resumoDoErro(new Error("a".repeat(1000)))).toHaveLength(300);
  });
});

describe("fila de reenvio pelo WhatsApp", () => {
  it("tenta por até 2 horas depois de a resposta ficar pronta; depois desiste e alerta", () => {
    const criada = new Date("2026-12-09T10:46:00Z");
    expect(desistirDoReenvio(criada, new Date("2026-12-09T10:47:00Z"))).toBe(false);
    expect(desistirDoReenvio(criada, new Date("2026-12-09T12:45:00Z"))).toBe(false);
    expect(desistirDoReenvio(criada, new Date("2026-12-09T12:47:00Z"))).toBe(true);
  });
});
