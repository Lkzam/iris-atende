import "server-only";
import { z } from "zod";

// Variáveis de ambiente lidas sob demanda: o build não quebra se faltar uma que só a rota X usa.
const esquema = {
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  APP_URL: z.url(),
  CHAVE_CRIPTOGRAFIA: z.string().regex(/^[0-9a-f]{64}$/i, "use 64 caracteres hex (openssl rand -hex 32)"),
  CRON_SECRET: z.string().min(16),
  ANTHROPIC_API_KEY: z.string().min(10),
  ANTHROPIC_MODEL: z.string().default("claude-haiku-5-5"),
  EVOLUTION_URL: z.url(),
  EVOLUTION_API_KEY: z.string().min(8),
  GOOGLE_CLIENT_ID: z.string().min(10),
  GOOGLE_CLIENT_SECRET: z.string().min(10),
  // E-mails (separados por vírgula) que podem abrir /admin, a página de gasto de IA de todas as empresas.
  ADMIN_EMAILS: z.string().default(""),
  // Cotação usada só para mostrar o gasto em reais (estimativa).
  COTACAO_DOLAR: z.coerce.number().positive().default(5.5),
  // Quem responde pelo serviço nas páginas públicas /privacidade e /termos (exigidas pelo Google para verificar o app).
  LEGAL_RESPONSAVEL: z.string().default(""),
  LEGAL_EMAIL: z.string().default(""),
  DEBOUNCE_SEGUNDOS: z.coerce.number().int().min(0).max(30).default(8),
  // Asaas (mesma conta do XMLBOT e do Verificador; o prefixo IRIS: no externalReference separa os produtos).
  ASAAS_API_KEY: z.string().trim().min(10),
  ASAAS_SANDBOX: z.enum(["true", "false"]).default("false"),
  // Token que o Asaas manda no header asaas-access-token do webhook (definido no painel do Asaas).
  ASAAS_WEBHOOK_TOKEN: z.string().trim().min(16),
  // E-mail que o sistema manda (WhatsApp caído). Gmail: smtp.gmail.com, 465, e a SENHA DE APP (não a senha normal).
  SMTP_HOST: z.string().trim().min(3),
  SMTP_PORTA: z.coerce.number().int().default(465),
  SMTP_USUARIO: z.string().trim().min(3),
  SMTP_SENHA: z.string().min(4),
  EMAIL_REMETENTE: z.string().trim().default(""),
} as const;

type Esquema = typeof esquema;
type Chave = keyof Esquema;

export function env<K extends Chave>(chave: K): z.infer<Esquema[K]> {
  const resultado = esquema[chave].safeParse(process.env[chave]);
  if (!resultado.success) {
    throw new Error(`Variável de ambiente ${chave} ausente ou inválida: ${resultado.error.issues[0]?.message}`);
  }
  return resultado.data as z.infer<Esquema[K]>;
}

export function temEnv(chave: Chave): boolean {
  return esquema[chave].safeParse(process.env[chave]).success;
}
