import "server-only";
import { env } from "@/lib/env";

// Cliente do Asaas (só no servidor). Autentica pelo header access_token (não é Bearer).
// Mesma conta do XMLBOT e do Verificador: o externalReference "IRIS:<empresa>" separa este produto.

export const PREFIXO_REFERENCIA = "IRIS:";
export const STATUS_PAGO = ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"];

function base() {
  return env("ASAAS_SANDBOX") === "true" ? "https://sandbox.asaas.com/api/v3" : "https://api.asaas.com/v3";
}

async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(base() + caminho, {
    method: metodo,
    headers: { access_token: env("ASAAS_API_KEY"), "Content-Type": "application/json", "User-Agent": "iris-atende" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`Asaas ${metodo} ${caminho.split("?")[0]}: HTTP ${r.status} ${texto.slice(0, 300)}`);
  return (texto ? JSON.parse(texto) : {}) as T;
}

export interface PagamentoAsaas {
  id: string;
  status: string;
  value: number;
  netValue?: number;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  dueDate: string;
  invoiceUrl?: string;
  subscription?: string;
  externalReference?: string | null;
}

const hoje = () => new Date().toISOString().slice(0, 10);

export async function criarCliente(d: { nome: string; cpfCnpj: string; email: string; telefone?: string; empresaId: string }) {
  const r = await chamar<{ id: string }>("POST", "/customers", {
    name: d.nome,
    cpfCnpj: d.cpfCnpj,
    email: d.email,
    ...(d.telefone ? { mobilePhone: d.telefone } : {}),
    externalReference: PREFIXO_REFERENCIA + d.empresaId,
    notificationDisabled: false,
  });
  return r.id;
}

export async function criarAssinatura(d: { cliente: string; valorReais: number; empresaId: string }) {
  const r = await chamar<{ id: string }>("POST", "/subscriptions", {
    customer: d.cliente,
    billingType: "UNDEFINED", // o cliente escolhe PIX, boleto ou cartão na página do Asaas
    value: d.valorReais,
    nextDueDate: hoje(),
    cycle: "MONTHLY",
    description: "Iris Atende - assinatura mensal",
    externalReference: PREFIXO_REFERENCIA + d.empresaId,
  });
  return r.id;
}

export async function pagamentosDaAssinatura(assinaturaId: string): Promise<PagamentoAsaas[]> {
  const r = await chamar<{ data: PagamentoAsaas[] }>("GET", `/subscriptions/${encodeURIComponent(assinaturaId)}/payments?limit=100`);
  return r.data ?? [];
}

/** Link da cobrança em aberto (a mais antiga ainda não paga), para o botão "Pagar agora". */
export async function cobrancaEmAberto(assinaturaId: string): Promise<{ url: string; vencimento: string; valor: number } | null> {
  const abertas = (await pagamentosDaAssinatura(assinaturaId))
    .filter((p) => p.status === "PENDING" || p.status === "OVERDUE")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const p = abertas[0];
  return p?.invoiceUrl ? { url: p.invoiceUrl, vencimento: p.dueDate, valor: p.value } : null;
}

export async function atualizarValor(assinaturaId: string, valorReais: number) {
  await chamar("PUT", `/subscriptions/${encodeURIComponent(assinaturaId)}`, { value: valorReais, updatePendingPayments: true });
}

export async function cancelarAssinatura(assinaturaId: string) {
  await chamar("DELETE", `/subscriptions/${encodeURIComponent(assinaturaId)}`);
}
