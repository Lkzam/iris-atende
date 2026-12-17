"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { env } from "@/lib/env";
import { exigirDono } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { emailConfigurado, enviarEmail } from "@/lib/email/enviar";
import { MAXIMO_USUARIOS } from "./limite";
import { lerGrupos } from "@/lib/acesso";

export interface EstadoConvite {
  erro?: string;
  mensagem?: string;
}


const linkDoConvite = (hash: string, tipo: "invite" | "recovery") =>
  `${env("APP_URL")}/auth/redefinir?token_hash=${encodeURIComponent(hash)}&type=${tipo}`;

function emailDeConvite(empresa: string, link: string) {
  return {
    assunto: `Convite para a equipe da ${empresa} no Iris Atende`,
    texto: [
      "Olá!",
      "",
      `Você foi convidado(a) para acessar o painel da ${empresa} no Iris Atende: conversas, agenda e alertas do atendimento pelo WhatsApp.`,
      "",
      "Para entrar, abra o link abaixo e crie a sua senha (ele vale por 24 horas e só pode ser usado uma vez):",
      link,
      "",
      "Se você não esperava este convite, ignore este e-mail.",
      "",
      "Iris Atende (mensagem automática)",
    ].join("\n"),
  };
}

/** Convida pelo e-mail. Quem ainda não tem conta recebe um link para criar a senha; quem já tem entra com a dela. */
export async function convidar(_: EstadoConvite, form: FormData): Promise<EstadoConvite> {
  const s = await exigirDono();
  const email = z.email("E-mail inválido.").safeParse(String(form.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { erro: email.error.issues[0].message };
  if (!emailConfigurado()) return { erro: "O envio de e-mail do sistema ainda não está configurado. Fale com o suporte do Iris." };
  const telas = lerGrupos(form);
  if (telas.length === 0) return { erro: "Marque pelo menos uma tela que a pessoa pode abrir." };

  const sb = supabaseAdmin();
  const { count } = await sb.from("membros").select("usuario_id", { count: "exact", head: true }).eq("empresa_id", s.empresaId);
  if ((count ?? 0) >= MAXIMO_USUARIOS) return { erro: `O limite é de ${MAXIMO_USUARIOS} usuários por empresa.` };

  // Conta nova: o próprio convite cria o usuário. Conta que já existe: só pega o id dela.
  let usuarioId: string;
  let link: string | null = null;
  const convite = await sb.auth.admin.generateLink({ type: "invite", email: email.data });
  if (convite.data.user && convite.data.properties) {
    usuarioId = convite.data.user.id;
    link = linkDoConvite(convite.data.properties.hashed_token, "invite");
  } else {
    const existente = await sb.auth.admin.generateLink({ type: "magiclink", email: email.data });
    if (!existente.data.user) {
      console.error("[usuarios] convite", convite.error?.message, existente.error?.message);
      return { erro: "Não foi possível convidar agora. Tente de novo em alguns minutos." };
    }
    usuarioId = existente.data.user.id;
  }

  // Um login, uma empresa: o painel abre sempre a empresa da pessoa.
  const { data: outra } = await sb.from("membros").select("empresa_id").eq("usuario_id", usuarioId).maybeSingle();
  if (outra?.empresa_id === s.empresaId) return { erro: "Esta pessoa já faz parte da equipe." };
  if (outra) return { erro: "Este e-mail já usa o Iris Atende em outra empresa. Use outro e-mail." };

  const { error } = await sb.from("membros").insert({ empresa_id: s.empresaId, usuario_id: usuarioId, papel: "atendente", telas });
  if (error) {
    console.error("[usuarios] membro", error.message);
    return { erro: "Não foi possível adicionar agora. Tente de novo." };
  }

  try {
    await enviarEmail({
      para: [email.data],
      ...(link
        ? emailDeConvite(s.empresaNome, link)
        : {
            assunto: `Você agora faz parte da equipe da ${s.empresaNome} no Iris Atende`,
            texto: `Olá!\n\nVocê foi adicionado(a) à equipe da ${s.empresaNome} no Iris Atende. Entre com o seu e-mail e a sua senha de sempre:\n${env("APP_URL")}/entrar\n\nIris Atende (mensagem automática)`,
          }),
    });
  } catch (erro) {
    console.error("[usuarios] e-mail", erro);
    revalidatePath("/painel/usuarios");
    return { erro: "A pessoa foi adicionada, mas o e-mail não saiu. Use \"Reenviar convite\" daqui a pouco." };
  }
  revalidatePath("/painel/usuarios");
  return { mensagem: link ? `Convite enviado para ${email.data}.` : `${email.data} já tinha conta e agora faz parte da equipe.` };
}

/** Confere que a pessoa é atendente DESTA empresa (nunca mexe no dono nem em outra empresa). */
async function atendenteDaEmpresa(empresaId: string, usuarioId: string) {
  if (!z.uuid().safeParse(usuarioId).success) return null;
  const { data } = await supabaseAdmin()
    .from("membros")
    .select("usuario_id, papel")
    .eq("empresa_id", empresaId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();
  return data?.papel === "atendente" ? data : null;
}

/** Muda as telas que um usuário convidado abre. */
export async function salvarTelas(form: FormData) {
  const s = await exigirDono();
  const alvo = await atendenteDaEmpresa(s.empresaId, String(form.get("usuario")));
  if (!alvo) return;
  const telas = lerGrupos(form);
  if (telas.length === 0) return;
  await supabaseAdmin().from("membros").update({ telas }).eq("empresa_id", s.empresaId).eq("usuario_id", alvo.usuario_id);
  revalidatePath("/painel/usuarios");
}

export async function remover(form: FormData) {
  const s = await exigirDono();
  const alvo = await atendenteDaEmpresa(s.empresaId, String(form.get("usuario")));
  if (!alvo) return;
  await supabaseAdmin().from("membros").delete().eq("empresa_id", s.empresaId).eq("usuario_id", alvo.usuario_id);
  revalidatePath("/painel/usuarios");
}

/** Convite expirou (24 h): manda outro link para criar a senha. */
export async function reenviarConvite(form: FormData) {
  const s = await exigirDono();
  const alvo = await atendenteDaEmpresa(s.empresaId, String(form.get("usuario")));
  if (!alvo || !emailConfigurado()) return;
  const sb = supabaseAdmin();
  const { data: u } = await sb.auth.admin.getUserById(alvo.usuario_id);
  const email = u.user?.email;
  if (!email || u.user?.last_sign_in_at) return; // já entrou: usa "Esqueci minha senha" se precisar
  let gerado = await sb.auth.admin.generateLink({ type: "invite", email });
  let tipo: "invite" | "recovery" = "invite";
  if (!gerado.data.properties) {
    gerado = await sb.auth.admin.generateLink({ type: "recovery", email });
    tipo = "recovery";
  }
  if (!gerado.data.properties) return;
  await enviarEmail({ para: [email], ...emailDeConvite(s.empresaNome, linkDoConvite(gerado.data.properties.hashed_token, tipo)) }).catch((e) =>
    console.error("[usuarios] reenviar", e),
  );
  revalidatePath("/painel/usuarios");
}
