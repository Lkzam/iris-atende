import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enviarPeloCanal, type Canal } from "./envio";
import { desistirDoReenvio, proximaTentativa, resumoDoErro } from "./resiliencia";

/**
 * Fila de reenvio: respostas da IA que ficaram prontas mas não saíram pelo WhatsApp (caiu, estava reconectando).
 * Reenvia o MESMO texto (sem chamar a IA de novo), com espera crescente (1, 2, 4, 8, até 15 min).
 * Desiste depois de REENVIO_MAXIMO_MS ou se alguém da equipe já respondeu a conversa, e avisa no painel.
 */
export async function reenviarRespostasPendentes(limite = 20) {
  const sb = supabaseAdmin();
  const agora = new Date();
  const { data } = await sb
    .from("mensagens")
    .select("id, conversa_id, texto, criado_em, envio_tentativas, proximo_envio_em")
    .eq("direcao", "saida")
    .eq("autor", "ia")
    .eq("status", "pendente")
    .not("proximo_envio_em", "is", null)
    .lte("proximo_envio_em", agora.toISOString())
    .order("proximo_envio_em")
    .limit(limite);

  let enviadas = 0;
  for (const m of data ?? []) {
    try {
      if (await reenviar(m, agora)) enviadas++;
    } catch (e) {
      console.error("[reenvio]", m.id, resumoDoErro(e));
    }
  }
  return enviadas;
}

type Pendente = { id: string; conversa_id: string; texto: string; criado_em: string; envio_tentativas: number; proximo_envio_em: string };

async function reenviar(m: Pendente, agora: Date): Promise<boolean> {
  const sb = supabaseAdmin();
  // Reserva: só uma varredura pega esta mensagem (se outra já pegou, proximo_envio_em mudou).
  const { data: reservada } = await sb
    .from("mensagens")
    .update({ proximo_envio_em: new Date(agora.getTime() + 2 * 60_000).toISOString() })
    .eq("id", m.id)
    .eq("status", "pendente")
    .eq("proximo_envio_em", m.proximo_envio_em)
    .select("id");
  if (!reservada?.length) return false;

  const { data: conversa } = await sb
    .from("conversas")
    .select("id, empresa_id, modo, canais(id, empresa_id, tipo, instancia, status, numero), clientes(telefone)")
    .eq("id", m.conversa_id)
    .single();
  if (!conversa) return false;

  // Alguém da equipe respondeu depois desta resposta (ou assumiu a conversa): mandar agora atrapalharia.
  const { count: humanas } = await sb
    .from("mensagens")
    .select("id", { count: "exact", head: true })
    .eq("conversa_id", m.conversa_id)
    .eq("autor", "humano")
    .gt("criado_em", m.criado_em);
  if (conversa.modo === "humano" || (humanas ?? 0) > 0) {
    await sb
      .from("mensagens")
      .update({ status: "erro", erro: "Não enviada: a equipe já respondeu esta conversa.", proximo_envio_em: null })
      .eq("id", m.id);
    return false;
  }

  if (desistirDoReenvio(new Date(m.criado_em), agora)) {
    await sb
      .from("mensagens")
      .update({ status: "erro", erro: `Não enviada depois de ${m.envio_tentativas} tentativas (WhatsApp fora do ar). Responda pelo painel.`, proximo_envio_em: null })
      .eq("id", m.id);
    await alertar(conversa.empresa_id, m.conversa_id);
    return false;
  }

  const canal = conversa.canais as unknown as Canal;
  const telefone = (conversa.clientes as unknown as { telefone: string }).telefone;
  const tentativas = m.envio_tentativas + 1;
  try {
    const { waMessageId } = await enviarPeloCanal(canal, telefone, m.texto);
    await sb
      .from("mensagens")
      .update({ status: "enviada", wa_message_id: waMessageId, erro: null, envio_tentativas: tentativas, ultimo_envio_em: agora.toISOString(), proximo_envio_em: null })
      .eq("id", m.id);
    return true;
  } catch (erro) {
    await sb
      .from("mensagens")
      .update({
        erro: resumoDoErro(erro),
        envio_tentativas: tentativas,
        ultimo_envio_em: agora.toISOString(),
        proximo_envio_em: proximaTentativa(tentativas, agora).toISOString(),
      })
      .eq("id", m.id);
    return false;
  }
}

/** Um alerta "sistema" por conversa enquanto não for resolvido. */
async function alertar(empresaId: string, conversaId: string) {
  const sb = supabaseAdmin();
  const { count } = await sb
    .from("classificacoes")
    .select("id", { count: "exact", head: true })
    .eq("conversa_id", conversaId)
    .eq("categoria", "sistema")
    .is("resolvido_em", null);
  if (count) return;
  await sb.from("classificacoes").insert({
    empresa_id: empresaId,
    conversa_id: conversaId,
    categoria: "sistema",
    prioridade: "alta",
    assunto: "WhatsApp fora do ar: resposta da IA não chegou ao cliente",
    precisa_humano: true,
    alerta: true,
    modelo: "sistema",
    versao_prompt: "-",
  });
}
