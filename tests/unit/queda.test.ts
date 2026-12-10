import { describe, expect, it } from "vitest";
import { deveAvisarQueda, emailDeQueda, mudancaDeConexao } from "@/lib/atendimento/queda";

const agora = new Date("2026-12-10T15:00:00Z");
const minutosAtras = (m: number) => new Date(agora.getTime() - m * 60_000).toISOString();

describe("mudancaDeConexao", () => {
  it("caiu estando conectado: guarda a hora da queda", () => {
    expect(mudancaDeConexao({ status: "conectado", desconectado_em: null, queda_avisada_em: null }, "desconectado", agora)).toEqual({
      status: "desconectado",
      desconectado_em: agora.toISOString(),
    });
  });

  it("reconectando depois de cair: mantém a hora da primeira queda", () => {
    const r = mudancaDeConexao({ status: "desconectado", desconectado_em: minutosAtras(3), queda_avisada_em: null }, "conectando", agora);
    expect(r).toEqual({ status: "conectando" });
  });

  it("nunca conectou (lendo o QR pela 1ª vez): não é queda", () => {
    expect(mudancaDeConexao({ status: "aguardando_qr", desconectado_em: null, queda_avisada_em: null }, "conectando", agora)).toEqual({
      status: "conectando",
    });
  });

  it("voltou: limpa a queda e o aviso (a próxima queda avisa de novo)", () => {
    expect(
      mudancaDeConexao({ status: "desconectado", desconectado_em: minutosAtras(30), queda_avisada_em: minutosAtras(20) }, "conectado", agora),
    ).toEqual({ status: "conectado", desconectado_em: null, queda_avisada_em: null });
  });
});

describe("deveAvisarQueda", () => {
  const caido = (min: number, avisado = false) => ({
    status: "desconectado",
    desconectado_em: minutosAtras(min),
    queda_avisada_em: avisado ? minutosAtras(1) : null,
  });
  it("espera 5 minutos (a Evolution reconecta sozinha em quedas curtas)", () => {
    expect(deveAvisarQueda(caido(4), agora)).toBe(false);
    expect(deveAvisarQueda(caido(5), agora)).toBe(true);
  });
  it("avisa uma vez só por queda", () => {
    expect(deveAvisarQueda(caido(30, true), agora)).toBe(false);
  });
  it("conectado ou sem hora de queda: não avisa", () => {
    expect(deveAvisarQueda({ status: "conectado", desconectado_em: minutosAtras(30), queda_avisada_em: null }, agora)).toBe(false);
    expect(deveAvisarQueda({ status: "desconectado", desconectado_em: null, queda_avisada_em: null }, agora)).toBe(false);
  });
});

it("e-mail de queda diz quando caiu (no fuso da empresa) e como reconectar", () => {
  const e = emailDeQueda({ empresa: "Salão Bella", desde: agora, fuso: "America/Sao_Paulo", appUrl: "https://x.app" });
  expect(e.assunto).toContain("Salão Bella");
  expect(e.texto).toContain("10/12 às 12:00");
  expect(e.texto).toContain("https://x.app/painel/conexoes");
});
