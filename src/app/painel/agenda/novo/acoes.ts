"use server";
import { revalidatePath } from "next/cache";
import { DateTime } from "luxon";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/cripto";
import { agoraMs } from "@/lib/tempo";
import { normalizarTelefone, ocorrencias, variantesDoTelefone, REPETICOES, type Repeticao } from "@/lib/agenda/manual";
import { sincronizarAgendamento } from "@/lib/atendimento/sincronizacao";

export type ResultadoOcorrencia = { quando: string; situacao: "criado" | "ja_criado" | "ocupado" | "passou" | "erro"; motivo?: string };
export type EstadoNovo = { erro?: string; resultados?: ResultadoOcorrencia[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Agendamento feito pela equipe (com repetição opcional). Cada ocorrência passa por criar_agendamento,
 * a mesma função da IA: horário ocupado não entra, e reenviar o mesmo formulário não duplica (chave = lote + horário).
 */
export async function criarAgendamentoManual(_: EstadoNovo, form: FormData): Promise<EstadoNovo> {
  const s = await exigirTela("/painel/agenda");
  const sb = await supabaseUsuario();
  const campo = (n: string) => String(form.get(n) ?? "").trim();

  const telefone = normalizarTelefone(campo("telefone"));
  if (!telefone) return { erro: "Informe o WhatsApp do cliente com DDD, por exemplo (11) 98765-4321." };
  const nome = campo("nome").slice(0, 80);
  const observacao = campo("observacao").slice(0, 300) || null;
  const servicoId = campo("servico");
  const profissionalId = campo("profissional");
  const lote = campo("lote");
  const repeticao = (campo("repeticao") in REPETICOES ? campo("repeticao") : "nao") as Repeticao;
  if (!UUID.test(servicoId) || !UUID.test(profissionalId) || !UUID.test(lote)) return { erro: "Escolha o serviço e o profissional." };

  // Leitura com o cliente do usuário (RLS): só enxerga serviço, profissional e vínculo da própria empresa.
  const [{ data: vinculo }, { data: empresa }] = await Promise.all([
    sb
      .from("profissional_servicos")
      .select("duracao_min, servicos!inner(id, nome, duracao_min, preco_centavos, ativo), profissionais!inner(id, nome, ativo)")
      .eq("empresa_id", s.empresaId)
      .eq("servico_id", servicoId)
      .eq("profissional_id", profissionalId)
      .maybeSingle(),
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
  ]);
  const servico = vinculo?.servicos as unknown as { duracao_min: number; preco_centavos: number | null; ativo: boolean } | undefined;
  const prof = vinculo?.profissionais as unknown as { ativo: boolean } | undefined;
  if (!vinculo || !servico?.ativo || !prof?.ativo) return { erro: "Esse profissional não faz esse serviço (veja em Profissionais)." };
  const duracaoMs = (vinculo.duracao_min ?? servico.duracao_min) * 60_000;
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";

  const datas = ocorrencias({ data: campo("data"), hora: campo("hora"), fuso, repeticao, vezes: Number(campo("vezes")) });
  if (!datas) return { erro: "Data ou horário inválido." };

  // Cliente: o mesmo que já conversou com a IA (com ou sem o 9), senão um novo.
  const admin = supabaseAdmin();
  const { data: existentes } = await admin
    .from("clientes")
    .select("id, nome")
    .eq("empresa_id", s.empresaId)
    .in("telefone", variantesDoTelefone(telefone))
    .limit(1);
  let clienteId = existentes?.[0]?.id as string | undefined;
  if (!clienteId) {
    const { data: novo, error } = await admin
      .from("clientes")
      .upsert({ empresa_id: s.empresaId, telefone, nome: nome || null }, { onConflict: "empresa_id,telefone" })
      .select("id")
      .single();
    if (error || !novo) return { erro: "Não foi possível salvar o cliente. Tente de novo." };
    clienteId = novo.id;
  } else if (nome && nome !== existentes![0].nome) {
    await admin.from("clientes").update({ nome }).eq("empresa_id", s.empresaId).eq("id", clienteId);
  }

  const resultados: ResultadoOcorrencia[] = [];
  const criados: string[] = [];
  for (const inicio of datas) {
    const quando = DateTime.fromJSDate(inicio, { zone: fuso }).setLocale("pt-BR").toFormat("ccc dd/MM/yyyy 'às' HH:mm");
    if (inicio.getTime() <= agoraMs()) {
      resultados.push({ quando, situacao: "passou" });
      continue;
    }
    const { data, error } = await admin.rpc("criar_agendamento", {
      p_empresa: s.empresaId,
      p_profissional: profissionalId,
      p_servico: servicoId,
      p_cliente: clienteId,
      p_conversa: null,
      p_inicio: inicio.toISOString(),
      p_fim: new Date(inicio.getTime() + duracaoMs).toISOString(),
      p_chave: sha256(["painel", s.empresaId, lote, profissionalId, servicoId, inicio.toISOString()].join("|")),
      p_origem: "painel",
      p_preco_centavos: servico.preco_centavos,
      p_observacao: observacao,
    });
    const r = data as { resultado: string; motivo?: string; agendamento?: { id: string } } | null;
    if (error || !r) resultados.push({ quando, situacao: "erro", motivo: "falha ao gravar" });
    else if (r.resultado === "criado") {
      resultados.push({ quando, situacao: "criado" });
      criados.push(r.agendamento!.id);
    } else if (r.resultado === "existente") resultados.push({ quando, situacao: "ja_criado" });
    else if (r.resultado === "conflito") resultados.push({ quando, situacao: "ocupado" });
    else resultados.push({ quando, situacao: "erro", motivo: r.motivo });
  }

  // Google Agenda: tenta agora; o que falhar a varredura refaz.
  await Promise.all(criados.map((id) => sincronizarAgendamento(id).catch((e) => console.error("[agenda] google", e))));
  revalidatePath("/painel/agenda");
  revalidatePath("/painel/agenda/novo");
  return { resultados };
}
