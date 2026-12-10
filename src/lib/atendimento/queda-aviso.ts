import "server-only";
import { env } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { emailConfigurado, enviarEmail } from "@/lib/email/enviar";
import { estadoConexao } from "@/lib/whatsapp/evolution";
import { configEvolution } from "./envio";
import { deveAvisarQueda, emailDeQueda, ESPERA_PARA_AVISAR_MS, mudancaDeConexao } from "./queda";

/** E-mails de quem precisa saber: o e-mail de avisos da empresa + os donos. */
export async function emailsDaEmpresa(empresaId: string): Promise<string[]> {
  const sb = supabaseAdmin();
  const [{ data: empresa }, { data: donos }] = await Promise.all([
    sb.from("empresas").select("email_aviso").eq("id", empresaId).single(),
    sb.from("membros").select("usuario_id").eq("empresa_id", empresaId).eq("papel", "dono"),
  ]);
  const emails = empresa?.email_aviso ? [empresa.email_aviso] : [];
  for (const d of donos ?? []) {
    const { data } = await sb.auth.admin.getUserById(d.usuario_id);
    if (data.user?.email) emails.push(data.user.email);
  }
  return [...new Set(emails.map((e) => e.toLowerCase()))];
}

/**
 * Varredura: avisa por e-mail as empresas cujo WhatsApp caiu há mais de 5 minutos (uma vez por queda).
 * Antes de avisar, pergunta à Evolution: se já voltou (o webhook de reconexão se perdeu), só corrige o status.
 * De 5 em 5 minutos também confere os canais "conectados" (o webhook de queda pode não ter chegado).
 */
export async function avisarQuedasDeWhatsApp(agora = new Date()): Promise<number> {
  const sb = supabaseAdmin();
  const cfg = configEvolution();

  if (agora.getUTCMinutes() % 5 === 0) {
    const { data: conectados } = await sb
      .from("canais")
      .select("id, instancia, status, desconectado_em, queda_avisada_em")
      .eq("tipo", "evolution")
      .eq("ativo", true)
      .eq("status", "conectado")
      .limit(200);
    for (const c of conectados ?? []) {
      const estado = await estadoConexao(cfg, c.instancia).catch(() => null); // Evolution fora do ar: não conclui nada
      if (estado && estado !== "conectado") {
        await sb.from("canais").update(mudancaDeConexao(c, estado, agora)).eq("id", c.id).eq("status", "conectado");
      }
    }
  }

  const { data: caidos } = await sb
    .from("canais")
    .select("id, empresa_id, instancia, status, desconectado_em, queda_avisada_em, empresas(nome, fuso)")
    .eq("tipo", "evolution")
    .eq("ativo", true)
    .neq("status", "conectado")
    .is("queda_avisada_em", null)
    .lt("desconectado_em", new Date(agora.getTime() - ESPERA_PARA_AVISAR_MS).toISOString())
    .limit(50);
  let avisados = 0;
  for (const c of caidos ?? []) {
    if (!deveAvisarQueda(c, agora)) continue;
    const estado = await estadoConexao(cfg, c.instancia).catch(() => null);
    if (estado === "conectado") {
      await sb.from("canais").update(mudancaDeConexao(c, "conectado", agora)).eq("id", c.id);
      continue;
    }
    // Marca antes de mandar (update condicional): duas varreduras ao mesmo tempo não mandam dois e-mails.
    const { data: marcado } = await sb
      .from("canais")
      .update({ queda_avisada_em: agora.toISOString() })
      .eq("id", c.id)
      .is("queda_avisada_em", null)
      .select("id");
    if (!marcado?.length) continue;
    avisados++;
    if (!emailConfigurado()) continue; // sem SMTP: fica só a faixa vermelha no painel
    const empresa = c.empresas as unknown as { nome: string; fuso: string };
    try {
      const para = await emailsDaEmpresa(c.empresa_id);
      if (para.length === 0) continue;
      await enviarEmail({
        para,
        ...emailDeQueda({ empresa: empresa.nome, desde: new Date(c.desconectado_em!), fuso: empresa.fuso, appUrl: env("APP_URL") }),
      });
    } catch (erro) {
      console.error("[queda] e-mail", c.empresa_id, erro);
    }
  }
  return avisados;
}
