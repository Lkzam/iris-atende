import { describe, expect, it } from "vitest";
import { promptDaEmpresa } from "@/lib/agente/prompt";
import { definicoesDaEmpresa, executarFerramenta } from "@/lib/agente/ferramentas";
import type { ContextoConversa, Operacoes } from "@/lib/agente/tipos";
import { REGRAS_PADRAO } from "@/lib/reservas/regras";
import { regrasDeHospedagem } from "@/lib/reservas/config";
import { textoDoLembreteDeReserva } from "@/lib/reservas/lembrete";

const base: ContextoConversa = {
  empresaId: "e",
  empresaNome: "Pousada Teste",
  nicho: "pousada",
  fuso: "America/Sao_Paulo",
  endereco: null,
  conversaId: "c",
  clienteId: "cl",
  clienteNome: null,
  clienteTelefone: "55",
  simulacao: false,
  config: {
    nomeAssistente: "Iris",
    tom: "",
    boasVindas: "",
    faq: "",
    regras: "",
    antecedenciaMinHoras: 2,
    janelaDias: 30,
    intervaloSlotsMin: 30,
    iaAtiva: true,
    iaPodeRemarcar: true,
    iaPodeCancelar: true,
    antecedenciaAlteracaoHoras: 0,
    pedirNome: true,
    pagamentoPerguntar: false,
    pagamentoPixChave: "",
    pagamentoPixTitular: "",
    pagamentoInstrucoes: "",
  },
};

describe("ferramentas de reserva", () => {
  it("só vão para a IA de quem tem quartos", () => {
    const sem = definicoesDaEmpresa(false).map((f) => f.name);
    const com = definicoesDaEmpresa(true).map((f) => f.name);
    expect(sem).not.toContain("reservar_quarto");
    expect(com).toEqual(expect.arrayContaining(["listar_quartos", "consultar_quartos", "reservar_quarto", "minhas_reservas", "remarcar_reserva", "cancelar_reserva"]));
  });

  it("valida a entrada antes de chamar a operação", async () => {
    let chamou = false;
    const ops = { consultarQuartos: async () => ((chamou = true), { ok: true }) } as unknown as Operacoes;
    const r = await executarFerramenta(ops, "consultar_quartos", { entrada: "amanhã", saida: "2027-01-12", hospedes: 2 });
    expect(r.ok).toBe(false);
    expect(chamou).toBe(false);
    const ok = await executarFerramenta(ops, "consultar_quartos", { entrada: "2027-01-10", saida: "2027-01-12", hospedes: 2 });
    expect(ok.ok).toBe(true);
    expect(chamou).toBe(true);
  });

  it("empresa sem reservas recebe erro claro se a IA tentar", async () => {
    const r = await executarFerramenta({} as Operacoes, "listar_quartos", {});
    expect(r.ok).toBe(false);
  });
});

describe("prompt de hospedagem", () => {
  it("não fala de reservas para quem não tem quartos", () => {
    expect(promptDaEmpresa(base)).not.toContain("reservas_de_hospedagem");
  });

  it("explica as regras e só fala de sinal quando há chave Pix", () => {
    const h = { ...REGRAS_PADRAO, sinalPct: 30 };
    const semPix = promptDaEmpresa({ ...base, hospedagem: h });
    expect(semPix).toContain("<reservas_de_hospedagem>");
    expect(semPix).toContain("Check-in a partir das 14:00");
    expect(semPix).not.toContain("sinal de 30%");
    const comPix = promptDaEmpresa({ ...base, hospedagem: h, config: { ...base.config, pagamentoPixChave: "chave@teste" } });
    expect(comPix).toContain("sinal de 30%");
    expect(comPix).toContain("chave@teste");
  });
});

describe("regras da hospedagem vindas do banco", () => {
  it("usa o padrão quando a coluna não existe (migração não rodada)", () => {
    expect(regrasDeHospedagem({})).toMatchObject({ checkin: "14:00", checkout: "12:00", minNoites: 1, sinalPct: 0 });
  });
  it("lê horários do Postgres (HH:MM:SS) e números", () => {
    const r = regrasDeHospedagem({ reserva_checkin: "15:00:00", reserva_checkout: "11:00:00", reserva_min_noites: 2, reserva_sinal_pct: 50, janela_dias: 365 });
    expect(r).toMatchObject({ checkin: "15:00", checkout: "11:00", minNoites: 2, sinalPct: 50, janelaDias: 365 });
  });
});

describe("lembrete da reserva", () => {
  it("diz quarto, entrada e saída com primeiro nome só", () => {
    const t = textoDoLembreteDeReserva({
      cliente: "Maria Souza",
      empresa: "Pousada Teste",
      quarto: "Quarto casal",
      entrada: "2027-01-10",
      saida: "2027-01-12",
      checkin: "14:00",
      checkout: "12:00",
      agora: new Date("2027-01-09T12:00:00-03:00"),
      fuso: "America/Sao_Paulo",
    });
    expect(t).toContain("Maria!");
    expect(t).not.toContain("Souza");
    expect(t).toContain("Quarto casal");
    expect(t).toContain("amanhã");
    expect(t).toContain("14:00");
  });
});

describe("hospedagem aparece quando o cliente pergunta o que a empresa oferece", () => {
  it("manda citar a hospedagem junto com os serviços", () => {
    expect(promptDaEmpresa({ ...base, hospedagem: REGRAS_PADRAO })).toContain("cite a hospedagem junto com os serviços");
  });
});
