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

export async function sair() {
  const sb = await supabaseUsuario();
  await sb.auth.signOut();
  redirect("/entrar");
}
