"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseUsuario } from "@/lib/supabase/servidor";
import { env } from "@/lib/env";

export interface EstadoForm {
  erro?: string;
  mensagem?: string;
}

const credenciais = z.object({
  email: z.email("E-mail inválido."),
  senha: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres."),
});

export async function entrar(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const dados = credenciais.safeParse({ email: form.get("email"), senha: form.get("senha") });
  if (!dados.success) return { erro: dados.error.issues[0].message };
  const sb = await supabaseUsuario();
  const { error } = await sb.auth.signInWithPassword({ email: dados.data.email, password: dados.data.senha });
  if (error) return { erro: "E-mail ou senha incorretos (ou e-mail ainda não confirmado)." };
  redirect("/painel");
}

export async function criarConta(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const dados = credenciais.safeParse({ email: form.get("email"), senha: form.get("senha") });
  if (!dados.success) return { erro: dados.error.issues[0].message };
  const sb = await supabaseUsuario();
  const { data, error } = await sb.auth.signUp({
    email: dados.data.email,
    password: dados.data.senha,
    options: { emailRedirectTo: `${env("APP_URL")}/auth/confirmar` },
  });
  if (error) return { erro: error.message };
  // Sem sessão: ou precisa confirmar o e-mail, ou o e-mail já tinha conta (o Supabase não diz qual, por segurança).
  if (!data.session) {
    return {
      mensagem:
        "Se este e-mail é novo, confirme pelo link que enviamos e depois entre. Se você já tem conta com ele, é só clicar em Entrar.",
    };
  }
  redirect("/cadastro/empresa");
}

/**
 * "Esqueci minha senha": o Supabase manda o link (com limite de envios por e-mail). A resposta é sempre a mesma,
 * exista ou não a conta, para ninguém descobrir quem usa o sistema.
 */
export async function pedirNovaSenha(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const email = z.email("E-mail inválido.").safeParse(form.get("email"));
  if (!email.success) return { erro: email.error.issues[0].message };
  const sb = await supabaseUsuario();
  const { error } = await sb.auth.resetPasswordForEmail(email.data, { redirectTo: `${env("APP_URL")}/auth/redefinir` });
  if (error?.status === 429) return { erro: "Muitos pedidos seguidos. Espere alguns minutos e tente de novo." };
  if (error) console.error("[entrar] nova senha", error.message);
  return {
    mensagem: "Se este e-mail tem conta, enviamos um link para criar uma senha nova. Confira também a caixa de spam.",
  };
}

const novaSenha = z
  .object({ senha: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres."), repetir: z.string() })
  .refine((d) => d.senha === d.repetir, { message: "As duas senhas não são iguais." });

/** Grava a senha nova de quem abriu o link do e-mail (esqueci a senha ou convite da equipe). */
export async function definirSenha(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const dados = novaSenha.safeParse({ senha: form.get("senha"), repetir: form.get("repetir") });
  if (!dados.success) return { erro: dados.error.issues[0].message };
  const sb = await supabaseUsuario();
  const { data } = await sb.auth.getUser();
  if (!data.user) return { erro: "O link expirou. Peça um novo em \"Esqueci minha senha\"." };
  const { error } = await sb.auth.updateUser({ password: dados.data.senha });
  if (error?.code === "same_password") return { erro: "Use uma senha diferente da anterior." };
  if (error?.code === "weak_password") return { erro: "Senha fraca ou já vazada na internet. Escolha outra." };
  if (error) return { erro: "Não deu para salvar a senha. Tente de novo." };
  redirect("/painel");
}

export async function sair() {
  const sb = await supabaseUsuario();
  await sb.auth.signOut();
  redirect("/entrar");
}
