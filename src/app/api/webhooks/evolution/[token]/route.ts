import { after } from "next/server";
import { env } from "@/lib/env";
import { sha256 } from "@/lib/cripto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { lerWebhookEvolution } from "@/lib/whatsapp/evolution";
import { registrarMensagem } from "@/lib/atendimento/entrada";
import { processarConversa } from "@/lib/atendimento/worker";
import type { Canal } from "@/lib/atendimento/envio";
import { mudancaDeConexao } from "@/lib/atendimento/queda";

// Tempo para o debounce (esperar o cliente terminar de digitar) + resposta da IA.
export const maxDuration = 120;

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Webhook da Evolution API. A URL de cada canal tem um segredo próprio (só o hash fica no banco):
 * é ele que diz de qual empresa é a mensagem.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sb = supabaseAdmin();
  const { data: canal } = await sb
    .from("canais")
    .select("id, empresa_id, tipo, instancia, status, numero, ativo, desconectado_em, queda_avisada_em")
    .eq("webhook_token_hash", sha256(token))
    .maybeSingle();
  if (!canal || !canal.ativo) return new Response("não autorizado", { status: 401 });

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return new Response("json inválido", { status: 400 });
  }

  const evento = lerWebhookEvolution(corpo);
  if (evento.tipo !== "ignorar" && evento.instancia !== canal.instancia) {
    return new Response("instância não confere", { status: 401 });
  }

  if (evento.tipo === "conexao") {
    // Guarda quando caiu (a varredura avisa por e-mail se não voltar em 5 min).
    await sb
      .from("canais")
      .update({ ...mudancaDeConexao(canal, evento.estado, new Date()), ...(evento.numero ? { numero: evento.numero } : {}) })
      .eq("id", canal.id);
    return Response.json({ ok: true });
  }
  if (evento.tipo !== "mensagem") return Response.json({ ok: true, ignorado: evento.motivo });

  const resultado = await registrarMensagem(canal as Canal, evento, sb);
  if (resultado.acao === "processar") {
    // Responde 200 já; a IA roda depois. Se esta execução morrer, a varredura pega a mensagem pendente.
    const debounceMs = env("DEBOUNCE_SEGUNDOS") * 1000;
    after(async () => {
      await esperar(debounceMs);
      await processarConversa(resultado.conversaId, { esperarSilencioMs: debounceMs }).catch((e) =>
        console.error("[webhook] processamento", e),
      );
    });
  }
  return Response.json({ ok: true });
}
