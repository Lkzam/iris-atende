import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { EventoWhatsApp } from "@/lib/whatsapp/evolution";
import type { Canal } from "./envio";

export const PAUSA_QUANDO_ATENDENTE_RESPONDE_HORAS = 12;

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

  // Mensagem enviada pelo número da empresa: eco do que o sistema mandou ou o atendente respondendo pelo celular.
  if (m.deMim) {
    const cliente = await obterCliente(sb, canal.empresa_id, m.telefone, null, false);
    if (!cliente) return { acao: "nada", motivo: "conversa pessoal (não é cliente)" };
    const conversaId = await obterConversa(sb, canal, cliente.id);
    const saidas = () => sb.from("mensagens").select("id").eq("conversa_id", conversaId).eq("direcao", "saida").limit(1);
    const [porId, porTexto] = await Promise.all([
      saidas().eq("wa_message_id", m.waMessageId),
      saidas().eq("texto", m.texto).gte("criado_em", new Date(Date.now() - 120_000).toISOString()),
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
    });
    if (error && error.code !== "23505") throw error;
    const pausa = new Date(Date.now() + PAUSA_QUANDO_ATENDENTE_RESPONDE_HORAS * 3_600_000).toISOString();
    await sb.from("conversas").update({ pausada_ate: pausa, ultima_mensagem_em: new Date().toISOString() }).eq("id", conversaId);
    return { acao: "nada", motivo: "atendente respondeu pelo celular; IA pausada" };
  }

  const cliente = await obterCliente(sb, canal.empresa_id, m.telefone, m.nome, true);
  const conversaId = await obterConversa(sb, canal, cliente!.id);
  const { error } = await sb.from("mensagens").insert({
    empresa_id: canal.empresa_id,
    conversa_id: conversaId,
    canal_id: canal.id,
    direcao: "entrada",
    autor: "cliente",
    texto: m.texto,
    wa_message_id: m.waMessageId,
    status: "pendente",
  });
  if (error?.code === "23505") return { acao: "nada", motivo: "mensagem repetida" }; // deduplicação pelo ID do WhatsApp
  if (error) throw error;
  await sb.from("conversas").update({ ultima_mensagem_em: new Date().toISOString() }).eq("id", conversaId);
  return { acao: "processar", conversaId };
}
