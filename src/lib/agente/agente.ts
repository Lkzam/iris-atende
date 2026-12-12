import Anthropic from "@anthropic-ai/sdk";
import { definicoesDaEmpresa, executarFerramenta } from "./ferramentas";
import { lerUso, type UsoChamada } from "./custos";
import { promptDaEmpresa, promptDoMomento, REGRAS_FIXAS } from "./prompt";
import type { ContextoConversa, MensagemHistorico, Operacoes, RespostaAgente } from "./tipos";

const MAX_VOLTAS = 8; // chamadas ao modelo por resposta (cada ferramenta usada conta uma volta)
const MAX_HISTORICO = 30; // mensagens antigas enviadas à IA (controle de custo)

export const RESPOSTA_DE_SEGURANCA =
  "Desculpe, não consegui concluir agora. Vou chamar uma pessoa da equipe para te ajudar. 🙏";

const PREFIXO_LEMBRETE = "[lembrete automático que o sistema enviou ao cliente]";

/**
 * Converte o histórico do banco em mensagens da API. Começa sempre pelo cliente.
 * Lembrete enviado ANTES da primeira mensagem do cliente (conversa que nasceu com o lembrete) vai junto da
 * primeira mensagem dele, como contexto: é a isso que ele está respondendo.
 */
export function montarMensagens(historico: MensagemHistorico[]): Anthropic.Beta.BetaMessageParam[] {
  const recentes = historico.filter((m) => m.autor !== "sistema" && m.texto.trim()).slice(-MAX_HISTORICO);
  const inicio = recentes.findIndex((m) => m.autor === "cliente");
  if (inicio < 0) return [];
  const lembreteAntes = recentes
    .slice(0, inicio)
    .filter((m) => m.autor === "lembrete")
    .at(-1);
  const mensagens: Anthropic.Beta.BetaMessageParam[] = [];
  for (const [i, m] of recentes.slice(inicio).entries()) {
    const papel = m.autor === "cliente" ? "user" : "assistant";
    let texto =
      m.autor === "humano"
        ? `[resposta de um atendente da equipe]\n${m.texto}`
        : m.autor === "lembrete"
          ? `${PREFIXO_LEMBRETE}\n${m.texto}`
          : m.texto;
    if (i === 0 && lembreteAntes) texto = `${PREFIXO_LEMBRETE}\n${lembreteAntes.texto}\n\n[resposta do cliente]\n${texto}`;
    const ultima = mensagens[mensagens.length - 1];
    if (ultima?.role === papel) {
      ultima.content = `${ultima.content as string}\n${texto}`; // junta mensagens seguidas do mesmo lado
    } else {
      mensagens.push({ role: papel, content: texto });
    }
  }
  if (mensagens[mensagens.length - 1]?.role !== "user") return []; // nada novo do cliente para responder
  return mensagens;
}

export interface EntradaAgente {
  cliente: Pick<Anthropic, "beta">;
  modelo: string;
  contexto: ContextoConversa;
  historico: MensagemHistorico[];
  operacoes: Operacoes;
  agora?: Date;
}

/** Roda o agente com ferramentas e devolve o texto a enviar ao cliente. */
export async function responderCliente(e: EntradaAgente): Promise<RespostaAgente | null> {
  const mensagens = montarMensagens(e.historico);
  if (mensagens.length === 0) return null;
  const primeiraResposta = !e.historico.some((m) => m.autor === "ia" || m.autor === "lembrete");

  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: "text", text: REGRAS_FIXAS },
    { type: "text", text: promptDaEmpresa(e.contexto), cache_control: { type: "ephemeral" } },
    { type: "text", text: promptDoMomento(e.contexto, e.agora ?? new Date(), primeiraResposta) },
  ];

  const ferramentasUsadas: string[] = [];
  let passouParaHumano = false;
  const uso: UsoChamada[] = [];

  for (let volta = 0; volta < MAX_VOLTAS; volta++) {
    const resposta = await e.cliente.beta.messages.create({
      model: e.modelo,
      max_tokens: 16000,
      system,
      tools: definicoesDaEmpresa(Boolean(e.contexto.hospedagem), Boolean(e.contexto.mesas)),
      messages: mensagens,
      output_config: { effort: "medium" },
      // Se o modelo recusar por política de segurança, o próprio servidor tenta outro modelo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    uso.push(lerUso(resposta.model ?? e.modelo, resposta.usage));

    if (resposta.stop_reason === "refusal") {
      await e.operacoes.chamarAtendente({ motivo: "A IA não pôde responder esta mensagem." });
      return { texto: RESPOSTA_DE_SEGURANCA, ferramentasUsadas, passouParaHumano: true, uso };
    }

    const chamadas = resposta.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const texto = resposta.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();

    if (resposta.stop_reason === "pause_turn") {
      mensagens.push({ role: "assistant", content: resposta.content });
      continue;
    }

    if (chamadas.length === 0 || resposta.stop_reason !== "tool_use") {
      if (!texto) break;
      return { texto, ferramentasUsadas, passouParaHumano, uso };
    }

    mensagens.push({ role: "assistant", content: resposta.content });
    const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const chamada of chamadas) {
      ferramentasUsadas.push(chamada.name);
      const resultado = await executarFerramenta(e.operacoes, chamada.name, chamada.input);
      if (chamada.name === "chamar_atendente" && resultado.ok) passouParaHumano = true;
      resultados.push({
        type: "tool_result",
        tool_use_id: chamada.id,
        content: JSON.stringify(resultado),
        is_error: !resultado.ok,
      });
    }
    mensagens.push({ role: "user", content: resultados }); // todos os resultados numa mensagem só
  }

  // Passou do limite de voltas ou terminou sem texto: não deixa o cliente sem resposta.
  if (!passouParaHumano) await e.operacoes.chamarAtendente({ motivo: "A IA não conseguiu concluir o atendimento." });
  return { texto: RESPOSTA_DE_SEGURANCA, ferramentasUsadas, passouParaHumano: true, uso };
}
