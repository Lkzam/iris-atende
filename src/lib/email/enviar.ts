import "server-only";
import { createTransport } from "nodemailer";
import { env, temEnv } from "@/lib/env";

export interface Email {
  para: string[];
  assunto: string;
  texto: string;
}

/** O envio de e-mail está configurado? Sem SMTP o sistema segue funcionando (o aviso fica só no painel). */
export function emailConfigurado(): boolean {
  return temEnv("SMTP_HOST") && temEnv("SMTP_USUARIO") && temEnv("SMTP_SENHA");
}

/** Manda um e-mail de texto simples. Lança se o servidor recusar (quem chama decide se tenta de novo). */
export async function enviarEmail(e: Email): Promise<void> {
  const para = [...new Set(e.para.map((x) => x.trim().toLowerCase()).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))];
  if (para.length === 0) throw new Error("Nenhum e-mail de destino válido.");
  const porta = env("SMTP_PORTA");
  const transporte = createTransport({
    host: env("SMTP_HOST"),
    port: porta,
    secure: porta === 465,
    // Senha de app do Gmail vem em 4 blocos com espaço ("abcd efgh ..."): o Gmail quer sem os espaços.
    auth: { user: env("SMTP_USUARIO"), pass: env("SMTP_HOST").includes("gmail") ? env("SMTP_SENHA").replace(/\s/g, "") : env("SMTP_SENHA") },
    connectionTimeout: 15_000,
    socketTimeout: 20_000,
  });
  await transporte.sendMail({
    from: env("EMAIL_REMETENTE") || `Iris Atende <${env("SMTP_USUARIO")}>`,
    to: para.join(", "),
    subject: e.assunto,
    text: e.texto,
  });
}
