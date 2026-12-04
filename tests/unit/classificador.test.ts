import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { classificarMensagem, geraAlerta } from "@/lib/agente/classificador";

/** Cliente falso: devolve o que a "IA" respondeu, sem rede. */
function clienteFalso(input: unknown, capturar?: (p: unknown) => void) {
  return {
    messages: {
      create: async (params: unknown) => {
        capturar?.(params);
        return {
          model: "claude-haiku-5-5",
          content: [{ type: "tool_use", id: "t", name: "registrar_classificacao", input }],
          usage: { input_tokens: 300, output_tokens: 40 },
        };
      },
    },
  } as unknown as Pick<Anthropic, "messages">;
}

describe("classificador estruturado", () => {
  it("devolve o JSON validado e o custo da chamada", async () => {
    let enviado: { tool_choice?: unknown; messages?: { content: string }[] } = {};
    const r = await classificarMensagem({
      cliente: clienteFalso(
        { categoria: "financeiro", prioridade: "alta", assunto: "Cobrança em dobro", precisa_humano: true },
        (p) => (enviado = p as typeof enviado),
      ),
      modelo: "claude-haiku-5-5",
      mensagens: ["fui cobrado duas vezes"],
    });
    expect(r.classificacao).toEqual({ categoria: "financeiro", prioridade: "alta", assunto: "Cobrança em dobro", precisa_humano: true });
    expect(r.uso.entrada).toBe(300);
    expect(enviado.tool_choice).toEqual({ type: "tool", name: "registrar_classificacao" });
    expect(enviado.messages?.[0].content).toContain("fui cobrado duas vezes");
  });

  it("recusa resposta fora do formato (nada inválido vai para o banco)", async () => {
    await expect(
      classificarMensagem({
        cliente: clienteFalso({ categoria: "fofoca", prioridade: "alta", assunto: "x", precisa_humano: false }),
        modelo: "m",
        mensagens: ["oi"],
      }),
    ).rejects.toThrow();
  });

  it("alerta quando precisa de pessoa ou é prioridade alta", () => {
    expect(geraAlerta({ prioridade: "alta", precisa_humano: false })).toBe(true);
    expect(geraAlerta({ prioridade: "baixa", precisa_humano: true })).toBe(true);
    expect(geraAlerta({ prioridade: "media", precisa_humano: false })).toBe(false);
  });
});
