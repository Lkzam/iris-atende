import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enviarPeloCanal, canalAtivoDaEmpresa } from "./envio";
import { numeroDeAviso } from "./formatos";

export type TipoAviso =
  | "agendamento_criado"
  | "agendamento_remarcado"
  | "agendamento_cancelado"
  | "atendente_solicitado"
  | "reserva_criada"
  | "reserva_remarcada"
  | "reserva_cancelada"
  | "mesa_reservada"
  | "mesa_remarcada"
  | "mesa_cancelada";

const MAX_TENTATIVAS = 5;

/**
 * Passo fixo do código (não depende do agente lembrar): grava o aviso e tenta enviar na hora.
 * Se falhar, fica com status 'erro' e a varredura reenvia.
 */
export async function avisarEmpresa(
  empresaId: string,
  tipo: TipoAviso,
  texto: string,
  agendamentoId: string | null,
  reservaId: string | null = null,
  reservaMesaId: string | null = null,
) {
  const sb = supabaseAdmin();
  const { data: empresa } = await sb.from("empresas").select("telefone_aviso").eq("id", empresaId).single();
  const destino = empresa?.telefone_aviso?.replace(/\D/g, "") ?? "";
  const { data: aviso, error } = await sb
    .from("notificacoes")
    .insert({
      empresa_id: empresaId,
      agendamento_id: agendamentoId,
      ...(reservaId ? { reserva_id: reservaId } : {}),
      ...(reservaMesaId ? { reserva_mesa_id: reservaMesaId } : {}),
      tipo,
      destino: destino || "-",
      texto,
      status: destino ? "pendente" : "erro",
      erro: destino ? null : "Cadastre o WhatsApp de avisos em Configurações.",
    })
    .select("id")
    .single();
  if (error) throw error;
  if (destino) await enviarAviso(aviso.id);
  // Agendamento com profissional que tem WhatsApp de aviso: ele recebe o mesmo aviso (só dos próprios atendimentos).
  if (agendamentoId) await avisarProfissional(empresaId, tipo, texto, agendamentoId, destino);
}

async function avisarProfissional(empresaId: string, tipo: TipoAviso, texto: string, agendamentoId: string, destinoEmpresa: string) {
  const sb = supabaseAdmin();
  const { data: ag } = await sb
    .from("agendamentos")
    .select("profissionais(whatsapp_aviso)")
    .eq("empresa_id", empresaId)
    .eq("id", agendamentoId)
    .maybeSingle();
  const prof = ag?.profissionais as unknown as { whatsapp_aviso: string | null } | null;
  const destino = numeroDeAviso(prof?.whatsapp_aviso);
  // Mesmo número da empresa: não manda duas vezes.
  if (!destino || destino === destinoEmpresa) return;
  const { data: aviso, error } = await sb
    .from("notificacoes")
    .insert({ empresa_id: empresaId, agendamento_id: agendamentoId, tipo, destino, texto, status: "pendente" })
    .select("id")
    .single();
  if (error) throw error;
  await enviarAviso(aviso.id);
}

export async function enviarAviso(avisoId: string) {
  const sb = supabaseAdmin();
  const { data: aviso } = await sb.from("notificacoes").select("*").eq("id", avisoId).single();
  if (!aviso || aviso.status === "enviado" || aviso.destino === "-") return;
  try {
    const canal = await canalAtivoDaEmpresa(aviso.empresa_id);
    if (!canal) throw new Error("WhatsApp da empresa não está conectado.");
    await enviarPeloCanal(canal, aviso.destino, aviso.texto);
    await sb
      .from("notificacoes")
      .update({ status: "enviado", enviado_em: new Date().toISOString(), tentativas: aviso.tentativas + 1, erro: null })
      .eq("id", avisoId);
  } catch (erro) {
    await sb
      .from("notificacoes")
      .update({ status: "erro", tentativas: aviso.tentativas + 1, erro: String((erro as Error).message).slice(0, 500) })
      .eq("id", avisoId);
  }
}

/** Reenvia avisos que falharam (chamado pela varredura). */
export async function reenviarAvisosPendentes(limite = 20) {
  const sb = supabaseAdmin();
  const { data } = await sb
    .from("notificacoes")
    .select("id")
    .in("status", ["pendente", "erro"])
    .neq("destino", "-")
    .lt("tentativas", MAX_TENTATIVAS)
    .lt("criado_em", new Date(Date.now() - 30_000).toISOString())
    .order("criado_em")
    .limit(limite);
  for (const a of data ?? []) await enviarAviso(a.id);
  return data?.length ?? 0;
}
