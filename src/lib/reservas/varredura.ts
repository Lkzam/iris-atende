import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { iaLiberadaParaEmpresa } from "@/lib/assinatura/servidor";
import { avisarEmpresa } from "@/lib/atendimento/avisos";
import { canalAtivoDaEmpresa, enviarPeloCanal } from "@/lib/atendimento/envio";
import { obterConversa } from "@/lib/atendimento/entrada";
import { horarioDeMandarLembrete } from "@/lib/atendimento/lembrete";
import { textoDoLembreteDeReserva } from "./lembrete";
import { centavosEmReais, dataCurta } from "./regras";
import { regrasDeHospedagem } from "./config";
import { sincronizarReserva } from "./google";

/** Pré-reservas cujo sinal não foi conferido no prazo: cancela (libera a vaga) e avisa a empresa. */
export async function expirarSinaisVencidos(): Promise<number> {
  const sb = supabaseAdmin();
  const { data, error } = await sb.rpc("expirar_sinais", { p_limite: 50 });
  if (error) throw error;
  const canceladas = (data ?? []) as { id: string; empresa_id: string; entrada: string; saida: string; nome_hospede: string | null; sinal_centavos: number }[];
  for (const r of canceladas) {
    await sincronizarReserva(r.id).catch((e) => console.error("[google] reserva", e));
    await avisarEmpresa(
      r.empresa_id,
      "reserva_cancelada",
      `⌛ *Pré-reserva cancelada: sinal não conferido no prazo*\n${r.nome_hospede ?? "Hóspede"}\n${dataCurta(r.entrada)} → ${dataCurta(r.saida)}\nSinal esperado: ${centavosEmReais(r.sinal_centavos)}\nSe o cliente pagou, crie a reserva de novo no painel (Reservas).`,
      null,
      r.id,
    ).catch((e) => console.error("[aviso]", e));
  }
  return canceladas.length;
}

/** Lembrete antes do check-in (config_ia.lembrete_horas antes). Igual ao lembrete de agendamento. */
export async function enviarLembretesDeReserva(agora = new Date()): Promise<number> {
  const sb = supabaseAdmin();
  const { data: fila, error } = await sb.rpc("lembretes_de_reserva", { p_limite: 50 });
  if (error) throw error;
  let enviados = 0;
  const liberada = new Map<string, boolean>();

  for (const item of (fila ?? []) as { reserva_id: string; empresa_id: string }[]) {
    const { data: r } = await sb
      .from("reservas")
      .select(
        "id, empresa_id, cliente_id, entrada, saida, status, lembrete_enviado_em, lembrete_tentativas, nome_hospede, clientes(nome, telefone), quartos(nome), empresas(nome, fuso, config_ia(reserva_checkin, reserva_checkout))",
      )
      .eq("id", item.reserva_id)
      .eq("empresa_id", item.empresa_id)
      .maybeSingle();
    if (!r || r.status !== "confirmada" || r.lembrete_enviado_em || !r.cliente_id) continue;
    const empresa = r.empresas as unknown as { nome: string; fuso: string; config_ia: Record<string, unknown> | Record<string, unknown>[] | null };
    if (!horarioDeMandarLembrete(agora, empresa.fuso)) continue;

    if (!liberada.has(r.empresa_id)) liberada.set(r.empresa_id, await iaLiberadaParaEmpresa(r.empresa_id));
    if (!liberada.get(r.empresa_id)) continue;
    const canal = await canalAtivoDaEmpresa(r.empresa_id);
    if (!canal) continue;

    const { data: reservado } = await sb
      .from("reservas")
      .update({ lembrete_enviado_em: agora.toISOString(), lembrete_tentativas: r.lembrete_tentativas + 1 })
      .eq("id", r.id)
      .is("lembrete_enviado_em", null)
      .select("id");
    if (!reservado?.length) continue;

    const cfg = (Array.isArray(empresa.config_ia) ? empresa.config_ia[0] : empresa.config_ia) ?? {};
    const regras = regrasDeHospedagem(cfg);
    const cliente = r.clientes as unknown as { nome: string | null; telefone: string };
    const texto = textoDoLembreteDeReserva({
      cliente: r.nome_hospede ?? cliente.nome,
      empresa: empresa.nome,
      quarto: (r.quartos as unknown as { nome: string }).nome,
      entrada: r.entrada,
      saida: r.saida,
      checkin: regras.checkin,
      checkout: regras.checkout,
      agora,
      fuso: empresa.fuso,
    });

    let mensagemId: string | null = null;
    try {
      const conversaId = await obterConversa(sb, canal, r.cliente_id);
      const { data: saida, error: erroInsert } = await sb
        .from("mensagens")
        .insert({ empresa_id: r.empresa_id, conversa_id: conversaId, canal_id: canal.id, direcao: "saida", autor: "lembrete", texto, status: "pendente" })
        .select("id")
        .single();
      if (erroInsert) throw erroInsert;
      mensagemId = saida.id;
      const { waMessageId } = await enviarPeloCanal(canal, cliente.telefone, texto);
      await sb.from("mensagens").update({ status: "enviada", wa_message_id: waMessageId }).eq("id", saida.id);
      await sb.from("reservas").update({ lembrete_erro: null }).eq("id", r.id);
      enviados++;
    } catch (erro) {
      if (mensagemId) await sb.from("mensagens").delete().eq("id", mensagemId);
      await sb
        .from("reservas")
        .update({ lembrete_enviado_em: null, lembrete_erro: String((erro as Error).message).slice(0, 300) })
        .eq("id", r.id);
      console.error("[lembrete] reserva", r.id, erro);
    }
  }
  return enviados;
}
