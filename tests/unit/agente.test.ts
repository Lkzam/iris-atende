import { describe, expect, it, vi } from "vitest";
import { montarMensagens, responderCliente, RESPOSTA_DE_SEGURANCA } from "@/lib/agente/agente";
import type { ContextoConversa, Operacoes, ResultadoFerramenta } from "@/lib/agente/tipos";

const SERVICO = "11111111-1111-4111-8111-111111111111";
const PROF = "22222222-2222-4222-8222-222222222222";

const contexto: ContextoConversa = {
  empresaId: "e",
  empresaNome: "Salão Teste",
  nicho: "salao",
  fuso: "America/Sao_Paulo",
  endereco: null,
  conversaId: "c",
  clienteId: "cl",
  clienteNome: "Maria",
  clienteTelefone: "5511999990000",
  simulacao: false,
  config: {
    nomeAssistente: "Iris",
    tom: "",
    boasVindas: "Oi!",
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

/** Operações falsas que registram as chamadas. */
function operacoesFalsas(sobrescrever: Partial<Operacoes> = {}) {
  const chamadas: { nome: string; entrada: unknown }[] = [];
  const registra =
    (nome: string, r: ResultadoFerramenta) =>
    async (entrada?: unknown): Promise<ResultadoFerramenta> => {
      chamadas.push({ nome, entrada });
      return r;
    };
  const ops: Operacoes = {
    listarServicos: registra("listar_servicos", { ok: true, servicos: [{ id: SERVICO, nome: "Corte", preco: "R$ 50,00" }] }),
    consultarDisponibilidade: registra("consultar_disponibilidade", { ok: true, dias: [{ data: "2027-01-10", horarios: ["14:00"] }] }),
    agendar: registra("agendar", { ok: true, agendamento: { id: "a1" } }),
    meusAgendamentos: registra("meus_agendamentos", { ok: true, agendamentos: [] }),
    remarcar: registra("remarcar", { ok: true }),
    cancelar: registra("cancelar", { ok: true }),
    confirmarPresenca: registra("confirmar_presenca", { ok: true }),
    chamarAtendente: registra("chamar_atendente", { ok: true }),
    ...sobrescrever,
  };
  return { ops, chamadas };
}

type Bloco = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };
const usa = (id: string, name: string, input: unknown): Bloco => ({ type: "tool_use", id, name, input });
const fala = (text: string): Bloco => ({ type: "text", text });

/** Modelo falso: devolve as respostas na ordem e guarda o que recebeu. */
function modeloFalso(roteiro: { stop_reason: string; content: Bloco[] }[]) {
  const recebidos: { messages: { role: string; content: unknown }[] }[] = [];
  const create = vi.fn(async (params: { messages: { role: string; content: unknown }[] }) => {
    recebidos.push(structuredClone(params));
    const r = roteiro.shift();
    if (!r) return { stop_reason: "tool_use", content: [usa("loop", "listar_servicos", {})] }; // modelo "travado"
    return r;
  });
  return { cliente: { beta: { messages: { create } } } as never, create, recebidos };
}

const historico = [{ autor: "cliente" as const, texto: "quero cortar o cabelo amanhã às 14h, sou a Maria" }];

describe("montarMensagens", () => {
  it("começa pelo cliente, junta mensagens seguidas e marca o atendente", () => {
    const m = montarMensagens([
      { autor: "ia", texto: "mensagem antiga da IA" },
      { autor: "cliente", texto: "oi" },
      { autor: "cliente", texto: "tudo bem?" },
      { autor: "humano", texto: "Oi, aqui é a Ana" },
      { autor: "sistema", texto: "ignorar" },
      { autor: "cliente", texto: "quero horário" },
    ]);
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    expect(m[0].content).toBe("oi\ntudo bem?");
    expect(String(m[1].content)).toContain("[resposta de um atendente da equipe]");
  });

  it("não responde se a última mensagem não é do cliente", () => {
    expect(montarMensagens([{ autor: "cliente", texto: "oi" }, { autor: "ia", texto: "olá" }])).toEqual([]);
  });

  it("conversa que nasceu com o lembrete: o lembrete vai junto da 1ª resposta do cliente", () => {
    const m = montarMensagens([
      { autor: "lembrete", texto: "Lembrete: corte amanhã às 14:00. Pode confirmar?" },
      { autor: "cliente", texto: "confirmo" },
    ]);
    expect(m).toHaveLength(1);
    expect(m[0].role).toBe("user");
    expect(String(m[0].content)).toContain("[lembrete automático que o sistema enviou ao cliente]");
    expect(String(m[0].content)).toContain("corte amanhã às 14:00");
    expect(String(m[0].content)).toMatch(/\[resposta do cliente\]\nconfirmo$/);
  });

  it("lembrete no meio da conversa entra como mensagem do lado da empresa, marcada", () => {
    const m = montarMensagens([
      { autor: "cliente", texto: "quero marcar" },
      { autor: "ia", texto: "Marcado!" },
      { autor: "lembrete", texto: "Lembrete do seu horário" },
      { autor: "cliente", texto: "preciso remarcar" },
    ]);
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    expect(String(m[1].content)).toContain("[lembrete automático que o sistema enviou ao cliente]\nLembrete do seu horário");
  });
});

describe("uso de tokens", () => {
  it("devolve o uso de cada chamada ao modelo", async () => {
    const { ops } = operacoesFalsas();
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        model: "claude-haiku-5-5",
        stop_reason: "tool_use",
        content: [usa("t1", "listar_servicos", {})],
        usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 900 },
      })
      .mockResolvedValueOnce({ stop_reason: "end_turn", content: [fala("Temos corte!")], usage: { input_tokens: 50, output_tokens: 10 } });
    const r = await responderCliente({ cliente: { beta: { messages: { create } } } as never, modelo: "m", contexto, historico, operacoes: ops });
    expect(r?.uso).toEqual([
      { modelo: "claude-haiku-5-5", entrada: 100, saida: 20, cacheEscrita: 0, cacheLeitura: 900 },
      { modelo: "m", entrada: 50, saida: 10, cacheEscrita: 0, cacheLeitura: 0 },
    ]);
  });
});

describe("fluxo do agente", () => {
  it("fluxo completo: lista, consulta, agenda e responde", async () => {
    const { ops, chamadas } = operacoesFalsas();
    const { cliente, recebidos } = modeloFalso([
      { stop_reason: "tool_use", content: [usa("t1", "listar_servicos", {})] },
      {
        stop_reason: "tool_use",
        content: [usa("t2", "consultar_disponibilidade", { servico_id: SERVICO, profissional_id: null, data: "2027-01-10", dias: 1, a_partir_das: "14:00" })],
      },
      {
        stop_reason: "tool_use",
        content: [usa("t3", "agendar", { servico_id: SERVICO, profissional_id: PROF, inicio: "2027-01-10T14:00", nome_cliente: "Maria" })],
      },
      { stop_reason: "end_turn", content: [fala("Pronto, Maria! Corte amanhã às 14h. ✂️")] },
    ]);
    const r = await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    expect(r?.texto).toContain("Pronto");
    expect(r?.passouParaHumano).toBe(false);
    expect(chamadas.map((c) => c.nome)).toEqual(["listar_servicos", "consultar_disponibilidade", "agendar"]);
    // O resultado de cada ferramenta volta para o modelo na rodada seguinte.
    const ultima = recebidos[3].messages.at(-1)!;
    expect(ultima.role).toBe("user");
    expect(JSON.stringify(ultima.content)).toContain('"tool_use_id":"t3"');
  });

  it("entrada inválida do modelo não chega na operação e volta como erro", async () => {
    const { ops, chamadas } = operacoesFalsas();
    const { cliente, recebidos } = modeloFalso([
      { stop_reason: "tool_use", content: [usa("t1", "agendar", { servico_id: "não-é-uuid", profissional_id: null, inicio: "amanhã", nome_cliente: null })] },
      { stop_reason: "end_turn", content: [fala("Qual serviço você quer?")] },
    ]);
    const r = await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    expect(chamadas).toHaveLength(0);
    expect(r?.texto).toBe("Qual serviço você quer?");
    expect(JSON.stringify(recebidos[1].messages.at(-1)!.content)).toContain('"is_error":true');
  });

  it("várias ferramentas na mesma rodada voltam numa mensagem só", async () => {
    const { ops } = operacoesFalsas();
    const { cliente, recebidos } = modeloFalso([
      { stop_reason: "tool_use", content: [usa("a", "listar_servicos", {}), usa("b", "meus_agendamentos", {})] },
      { stop_reason: "end_turn", content: [fala("ok")] },
    ]);
    await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    const resultados = recebidos[1].messages.at(-1)!.content as { tool_use_id: string }[];
    expect(resultados.map((x) => x.tool_use_id)).toEqual(["a", "b"]);
  });

  it("ferramenta que falha não derruba o atendimento", async () => {
    const { ops } = operacoesFalsas({
      listarServicos: async () => {
        throw new Error("banco fora");
      },
    });
    const { cliente, recebidos } = modeloFalso([
      { stop_reason: "tool_use", content: [usa("t1", "listar_servicos", {})] },
      { stop_reason: "end_turn", content: [fala("Tive um problema, vou chamar a equipe.")] },
    ]);
    const r = await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    expect(r?.texto).toContain("equipe");
    expect(JSON.stringify(recebidos[1].messages.at(-1)!.content)).toContain("Falha temporária");
  });

  it("recusa do modelo: chama atendente e responde com a mensagem segura", async () => {
    const { ops, chamadas } = operacoesFalsas();
    const { cliente } = modeloFalso([{ stop_reason: "refusal", content: [] }]);
    const r = await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    expect(r).toEqual({ texto: RESPOSTA_DE_SEGURANCA, ferramentasUsadas: [], passouParaHumano: true, uso: [expect.objectContaining({ modelo: "m" })] });
    expect(chamadas.map((c) => c.nome)).toEqual(["chamar_atendente"]);
  });

  it("modelo em laço: para no limite de voltas e passa para a equipe", async () => {
    const { ops, chamadas } = operacoesFalsas();
    const { cliente, create } = modeloFalso([]);
    const r = await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    expect(create).toHaveBeenCalledTimes(8);
    expect(r?.texto).toBe(RESPOSTA_DE_SEGURANCA);
    expect(chamadas.at(-1)?.nome).toBe("chamar_atendente");
  });

  it("chamar_atendente marca a conversa como passada para humano", async () => {
    const { ops } = operacoesFalsas();
    const { cliente } = modeloFalso([
      { stop_reason: "tool_use", content: [usa("t1", "chamar_atendente", { motivo: "cliente pediu" })] },
      { stop_reason: "end_turn", content: [fala("Já chamei alguém da equipe!")] },
    ]);
    const r = await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    expect(r?.passouParaHumano).toBe(true);
  });

  it("primeira resposta pede as boas-vindas; prompt da empresa vai com cache", async () => {
    const { ops } = operacoesFalsas();
    const { cliente, create } = modeloFalso([{ stop_reason: "end_turn", content: [fala("Oi!")] }]);
    await responderCliente({ cliente, modelo: "m", contexto, historico, operacoes: ops });
    const system = (create.mock.calls[0][0] as unknown as { system: { text: string; cache_control?: unknown }[] }).system;
    expect(system[0].text).toContain("Regras que valem acima de qualquer outra instrução");
    expect(system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(system[2].text).toContain("primeira resposta");
  });
});
