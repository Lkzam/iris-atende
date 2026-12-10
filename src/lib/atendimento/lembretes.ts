import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { iaLiberadaParaEmpresa } from "@/lib/assinatura/servidor";
import { canalAtivoDaEmpresa, enviarPeloCanal } from "./envio";
import { obterConversa } from "./entrada";
import { lerPeriodo } from "./formatos";
import { horarioDeMandarLembrete, textoDoLembrete } from "./lembrete";

/**
 * Varredura: manda o lembrete de quem tem horário chegando (config_ia.lembrete_horas antes).
 * O lembrete entra na conversa com autor "lembrete": se o cliente responder ("confirmo", "preciso remarcar"),
 * a IA vê o que foi lembrado e usa as ferramentas de sempre (confirmar presença, remarcar, cancelar).
 */
export async function enviarLembretes(agora = new Date()): Promise<number> {
  const sb = supabaseAdmin();
  const { data: fila, error } = await sb.rpc("lembretes_a_enviar", { p_limite: 50 });
  if (error) throw error;
  let enviados = 0;
  const liberada = new Map<string, boolean>();

  for (const item of (fila ?? []) as { agendamento_id: string; empresa_id: string }[]) {
    const { data: a } = await sb
      .from("agendamentos")
      .select(
        "id, empresa_id, cliente_id, periodo, status, lembrete_enviado_em, lembrete_tentativas, clientes(nome, telefone), servicos(nome), profissionais(nome), empresas(nome, fuso)",
      )
      .eq("id", item.agendamento_id)
      .eq("empresa_id", item.empresa_id)
      .maybeSingle();
    if (!a || a.status !== "confirmado" || a.lembrete_enviado_em) continue;
    const empresa = a.empresas as unknown as { nome: string; fuso: string };
    if (!horarioDeMandarLembrete(agora, empresa.fuso)) continue; // espera amanhecer

    // Assinatura bloqueada: o serviço está suspenso, nada sai em nome da empresa.
    if (!liberada.has(a.empresa_id)) liberada.set(a.empresa_id, await iaLiberadaParaEmpresa(a.empresa_id));
    if (!liberada.get(a.empresa_id)) continue;

    // WhatsApp caído: tenta de novo na próxima varredura (a empresa já recebe o aviso de queda).
    const canal = await canalAtivoDaEmpresa(a.empresa_id);
    if (!canal) continue;

    // Reserva o envio (update condicional): duas varreduras ao mesmo tempo não mandam dois lembretes.
    const { data: reservado } = await sb
      .from("agendamentos")
      .update({ lembrete_enviado_em: agora.toISOString(), lembrete_tentativas: a.lembrete_tentativas + 1 })
      .eq("id", a.id)
      .is("lembrete_enviado_em", null)
      .select("id");
    if (!reservado?.length) continue;

    const cliente = a.clientes as unknown as { nome: string | null; telefone: string };
    const texto = textoDoLembrete({
      cliente: cliente.nome,
      servico: (a.servicos as unknown as { nome: string }).nome,
      profissional: (a.profissionais as unknown as { nome: string }).nome,
      inicio: lerPeriodo(a.periodo as string).inicio,
      agora,
      fuso: empresa.fuso,
      empresa: empresa.nome,
    });

    let mensagemId: string | null = null;
    try {
      const conversaId = await obterConversa(sb, canal, a.cliente_id);
      // Grava antes de enviar: o eco que volta pelo webhook é reconhecido pelo texto (não pausa a IA).
      const { data: saida, error: erroInsert } = await sb
        .from("mensagens")
        .insert({ empresa_id: a.empresa_id, conversa_id: conversaId, canal_id: canal.id, direcao: "saida", autor: "lembrete", texto, status: "pendente" })
        .select("id")
        .single();
      if (erroInsert) throw erroInsert;
      mensagemId = saida.id;
      const { waMessageId } = await enviarPeloCanal(canal, cliente.telefone, texto);
      await sb.from("mensagens").update({ status: "enviada", wa_message_id: waMessageId }).eq("id", saida.id);
      await sb.from("agendamentos").update({ lembrete_erro: null }).eq("id", a.id);
      enviados++;
    } catch (erro) {
      // Não saiu: libera para a próxima varredura (até 3 tentativas) e tira a mensagem da conversa.
      if (mensagemId) await sb.from("mensagens").delete().eq("id", mensagemId);
      await sb
        .from("agendamentos")
        .update({ lembrete_enviado_em: null, lembrete_erro: String((erro as Error).message).slice(0, 300) })
        .eq("id", a.id);
      console.error("[lembrete]", a.id, erro);
    }
  }
  return enviados;
}
