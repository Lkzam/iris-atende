import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { EventoWhatsApp } from "@/lib/whatsapp/evolution";
import type { Canal } from "./envio";
import { antigaDemaisParaIa, fimDaPausa, horarioDaMensagem } from "./chegada";

export { PAUSA_QUANDO_ATENDENTE_RESPONDE_HORAS } from "./chegada";

type Mensagem = Extract<EventoWhatsApp, { tipo: "mensagem" }>;

export type ResultadoEntrada =
  | { acao: "processar"; conversaId: string }
  | { acao: "nada"; motivo: string };

async function obterCliente(sb: SupabaseClient, empresaId: string, telefone: string, nome: string | null, criar: boolean) {
  const busca = () => sb.from("clientes").select("id, nome").eq("empresa_id", empresaId).eq("telefone", telefone).maybeSingle();
  let { data } = await busca();
  if (!data && criar) {
    const { error } = await sb.from("clientes").insert({ empresa_id: empresaId, telefone, nome });
    if (error && error.code !== "23505") throw error; // 23505: outra requisição criou junto
    ({ data } = await busca());
  } else if (data && !data.nome && nome) {
    await sb.from("clientes").update({ nome }).eq("id", data.id);
  }
  return data;
}

export async function obterConversa(sb: SupabaseClient, canal: Canal, clienteId: string) {
  const busca = () =>
    sb.from("conversas").select("id").eq("canal_id", canal.id).eq("cliente_id", clienteId).maybeSingle();
  let { data } = await busca();
  if (!data) {
    const { error } = await sb.from("conversas").insert({ empresa_id: canal.empresa_id, canal_id: canal.id, cliente_id: clienteId });
    if (error && error.code !== "23505") throw error;
    ({ data } = await busca());
  }
  return data!.id as string;
}

/**
 * Grava a mensagem que chegou. A empresa vem do CANAL (resolvido pelo segredo da URL do webhook),
 * nunca de algo escrito pelo cliente.
 */
export async function registrarMensagem(canal: Canal, m: Mensagem, sb: SupabaseClient = supabaseAdmin()): Promise<ResultadoEntrada> {
  if (canal.numero && m.telefone === canal.numero) return { acao: "nada", motivo: "mensagem para o próprio número" };

  const agora = new Date();
  const horario = horarioDaMensagem(m.enviadaEm, agora).toISOString();

  // Mensagem enviada pelo número da empresa: eco do que o sistema mandou ou o atendente respondendo pelo celular.
  if (m.deMim) {
    const pausaAte = fimDaPausa(m.enviadaEm, agora);
    const pausaValendo = pausaAte.getTime() > agora.getTime();
    // Quem ainda não é cliente ganha cadastro só se a pausa ainda vale: o atendente falou com ele há pouco e a IA
    // precisa saber disso se ele responder (ex.: mensagens que chegam juntas depois de reconectar o WhatsApp).
    const cliente = await obterCliente(sb, canal.empresa_id, m.telefone, null, pausaValendo);
    if (!cliente) return { acao: "nada", motivo: "conversa pessoal (não é cliente)" };
    const conversaId = await obterConversa(sb, canal, cliente.id);
    const recente = new Date(agora.getTime() - 120_000).toISOString();
    const saidas = () => sb.from("mensagens").select("id").eq("conversa_id", conversaId).eq("direcao", "saida").limit(1);
    const [porId, porTexto] = await Promise.all([
      saidas().eq("wa_message_id", m.waMessageId),
      // Reenvio pela fila também gera eco: vale a hora da última tentativa, não só a da criação.
      saidas().eq("texto", m.texto).or(`criado_em.gte.${recente},ultimo_envio_em.gte.${recente}`),
    ]);
    if (porId.data?.length || porTexto.data?.length) return { acao: "nada", motivo: "eco de mensagem do sistema" };
    const { error } = await sb.from("mensagens").insert({
      empresa_id: canal.empresa_id,
      conversa_id: conversaId,
      canal_id: canal.id,
      direcao: "saida",
      autor: "humano",
      texto: m.texto,
      wa_message_id: m.waMessageId,
      status: "enviada",
      criado_em: horario,
    });
    if (error && error.code !== "23505") throw error;
    if (!pausaValendo) return { acao: "nada", motivo: "resposta antiga do atendente (pausa já acabou)" };
    // Só estende a pausa: uma resposta antiga não encurta uma pausa mais nova.
    await sb
      .from("conversas")
      .update({ pausada_ate: pausaAte.toISOString(), ultima_mensagem_em: agora.toISOString() })
      .eq("id", conversaId)
      .or(`pausada_ate.is.null,pausada_ate.lt.${pausaAte.toISOString()}`);
    return { acao: "nada", motivo: "atendente respondeu pelo celular; IA pausada" };
  }

  const cliente = await obterCliente(sb, canal.empresa_id, m.telefone, m.nome, true);
  const conversaId = await obterConversa(sb, canal, cliente!.id);
  const antiga = antigaDemaisParaIa(m.enviadaEm, agora);
  const { error } = await sb.from("mensagens").insert({
    empresa_id: canal.empresa_id,
    conversa_id: conversaId,
    canal_id: canal.id,
    direcao: "entrada",
    autor: "cliente",
    texto: m.texto,
    wa_message_id: m.waMessageId,
    // Escrita há muitas horas (chegou de uma vez depois de reconectar): fica no painel, a IA não responde.
    status: antiga ? "ignorada" : "pendente",
    erro: antiga ? "Mensagem antiga (chegou atrasada pelo WhatsApp): a IA não respondeu." : null,
    criado_em: horario,
  });
  if (error?.code === "23505") return { acao: "nada", motivo: "mensagem repetida" }; // deduplicação pelo ID do WhatsApp
  if (error) throw error;
  await sb.from("conversas").update({ ultima_mensagem_em: agora.toISOString() }).eq("id", conversaId);
  if (antiga) return { acao: "nada", motivo: "mensagem antiga" };
  return { acao: "processar", conversaId };
}
