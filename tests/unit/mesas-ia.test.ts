import { describe, expect, it } from "vitest";
import { promptDaEmpresa } from "@/lib/agente/prompt";
import { definicoesDaEmpresa, executarFerramenta } from "@/lib/agente/ferramentas";
import type { ContextoConversa, Operacoes } from "@/lib/agente/tipos";
import { REGRAS_MESA_PADRAO } from "@/lib/mesas/regras";
import { regrasDeMesa } from "@/lib/mesas/config";
import { textoDoLembreteDeMesa } from "@/lib/mesas/lembrete";

const base: ContextoConversa = {
  empresaId: "e",
  empresaNome: "Restaurante Teste",
  nicho: "restaurante",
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

describe("ferramentas de mesa", () => {
  it("só vão para a IA de quem tem mesas", () => {
    expect(definicoesDaEmpresa(false, false).map((f) => f.name)).not.toContain("reservar_mesa");
    expect(definicoesDaEmpresa(false, true).map((f) => f.name)).toEqual(
      expect.arrayContaining(["consultar_mesas", "reservar_mesa", "minhas_reservas_mesa", "remarcar_reserva_mesa", "cancelar_reserva_mesa"]),
    );
    expect(definicoesDaEmpresa(false, true).map((f) => f.name)).not.toContain("reservar_quarto");
  });

  it("valida horário e pessoas antes de chamar a operação", async () => {
    let chamou = false;
    const ops = { reservarMesa: async () => ((chamou = true), { ok: true }) } as unknown as Operacoes;
    const ruim = await executarFerramenta(ops, "reservar_mesa", { inicio: "amanhã 20h", pessoas: 2, nome_cliente: null, observacao: null });
    expect(ruim.ok).toBe(false);
    expect(chamou).toBe(false);
    const bom = await executarFerramenta(ops, "reservar_mesa", { inicio: "2027-06-10T20:00", pessoas: 2, nome_cliente: "Ana", observacao: null });
    expect(bom.ok).toBe(true);
  });

  it("empresa sem mesas recebe erro claro", async () => {
    expect((await executarFerramenta({} as Operacoes, "minhas_reservas_mesa", {})).ok).toBe(false);
  });
});

describe("prompt do restaurante", () => {
  it("não fala de mesa para quem não tem mesas", () => {
    expect(promptDaEmpresa(base)).not.toContain("reserva_de_mesa");
  });
  it("traz tolerância e limite de grupo", () => {
    const p = promptDaEmpresa({ ...base, mesas: { ...REGRAS_MESA_PADRAO, toleranciaMin: 20, grupoMax: 8 } });
    expect(p).toContain("<reserva_de_mesa>");
    expect(p).toContain("20 minutos");
    expect(p).toContain("acima de 8 pessoas");
  });
});

describe("regras do restaurante vindas do banco", () => {
  it("usa o padrão quando a coluna não existe", () => {
    expect(regrasDeMesa({})).toMatchObject({ duracaoMin: 120, intervaloMin: 30, toleranciaMin: 15, grupoMax: 10 });
  });
  it("lê os números e as regras gerais", () => {
    expect(regrasDeMesa({ mesa_duracao_min: 90, mesa_grupo_max: 6, antecedencia_min_horas: 3 })).toMatchObject({
      duracaoMin: 90,
      grupoMax: 6,
      antecedenciaMinHoras: 3,
    });
  });
});

describe("lembrete da mesa", () => {
  it("diz dia, hora, pessoas e tolerância com primeiro nome só", () => {
    const t = textoDoLembreteDeMesa({
      cliente: "Carlos Lima",
      empresa: "Restaurante Teste",
      inicio: new Date("2027-06-10T20:00:00-03:00"),
      pessoas: 4,
      toleranciaMin: 15,
      agora: new Date("2027-06-09T12:00:00-03:00"),
      fuso: "America/Sao_Paulo",
    });
    expect(t).toContain("Carlos!");
    expect(t).not.toContain("Lima");
    expect(t).toContain("4 pessoas");
    expect(t).toContain("amanhã");
    expect(t).toContain("20:00");
    expect(t).toContain("15 minutos");
  });
});

describe("reservas aparecem quando o cliente pergunta o que a empresa oferece", () => {
  it("restaurante e hospedagem mandam citar a reserva junto com os serviços", () => {
    const p = promptDaEmpresa({ ...base, mesas: REGRAS_MESA_PADRAO });
    expect(p).toContain("cite a reserva de mesa junto com os serviços");
  });
});
