import { describe, expect, it } from "vitest";
import { bloqueioDeAlteracao, faltaNome, problemaPagamento } from "@/lib/atendimento/regras";

const agora = new Date("2027-01-10T12:00:00Z");
const daqui = (horas: number) => new Date(agora.getTime() + horas * 3_600_000);
const livre = { iaPodeRemarcar: true, iaPodeCancelar: true, antecedenciaAlteracaoHoras: 0 };

describe("regras de fluxo de remarcar/cancelar", () => {
  it("padrão: pode a qualquer momento", () => {
    expect(bloqueioDeAlteracao(livre, "cancelar", daqui(1), agora)).toBeNull();
    expect(bloqueioDeAlteracao(livre, "remarcar", daqui(1), agora)).toBeNull();
  });

  it("empresa desligou o cancelamento pela IA", () => {
    const r = bloqueioDeAlteracao({ ...livre, iaPodeCancelar: false }, "cancelar", daqui(48), agora);
    expect(r).toContain("chamar_atendente");
    expect(bloqueioDeAlteracao({ ...livre, iaPodeCancelar: false }, "remarcar", daqui(48), agora)).toBeNull();
  });

  it("prazo mínimo: dentro do prazo bloqueia, fora libera", () => {
    const cfg = { ...livre, antecedenciaAlteracaoHoras: 24 };
    expect(bloqueioDeAlteracao(cfg, "remarcar", daqui(23), agora)).toContain("24h");
    expect(bloqueioDeAlteracao(cfg, "remarcar", daqui(25), agora)).toBeNull();
  });
});

describe("pedir nome", () => {
  it("exige o nome só quando a opção está ligada", () => {
    expect(faltaNome({ pedirNome: true }, null)).toBe(true);
    expect(faltaNome({ pedirNome: true }, "  ")).toBe(true);
    expect(faltaNome({ pedirNome: true }, "Maria")).toBe(false);
    expect(faltaNome({ pedirNome: false }, null)).toBe(false);
  });
});

describe("forma de pagamento", () => {
  const desligado = { pagamentoPerguntar: false, pagamentoPixChave: "" };
  const comPix = { pagamentoPerguntar: true, pagamentoPixChave: "contato@salao.com" };
  const semChave = { pagamentoPerguntar: true, pagamentoPixChave: "  " };

  it("empresa não usa: agenda sem perguntar nada", () => {
    expect(problemaPagamento(desligado, null)).toBeNull();
    expect(problemaPagamento(desligado, "pix")).toBeNull();
  });

  it("com chave Pix: exige a escolha antes de agendar", () => {
    expect(problemaPagamento(comPix, null)).toContain("Pix");
    expect(problemaPagamento(comPix, "pix")).toBeNull();
    expect(problemaPagamento(comPix, "presencial")).toBeNull();
  });

  it("sem chave cadastrada: só presencial, nunca Pix", () => {
    expect(problemaPagamento(semChave, null)).toContain("presencial");
    expect(problemaPagamento(semChave, "pix")).toContain("não recebe Pix");
    expect(problemaPagamento(semChave, "presencial")).toBeNull();
  });
});
