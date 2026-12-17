import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DateTime } from "luxon";
import { env } from "@/lib/env";
import { supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata = { title: "Gasto de IA por empresa · Iris Atende" };

const FUSO = "America/Sao_Paulo";

/** Só e-mails confirmados listados em ADMIN_EMAILS. Para os demais a página "não existe". */
async function exigirAdmin() {
  const { data } = await (await supabaseUsuario()).auth.getUser();
  if (!data.user) redirect("/entrar");
  const permitidos = env("ADMIN_EMAILS")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const email = data.user.email?.toLowerCase();
  if (!email || !data.user.email_confirmed_at || !permitidos.includes(email)) notFound();
}

interface Linha {
  empresa_id: string;
  empresa_nome: string;
  conversas: number;
  respostas: number;
  respostas_simulador: number;
  tokens_entrada: number;
  tokens_saida: number;
  custo_usd: number;
  custo_simulador_usd: number;
}

const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: number) => v.toLocaleString("pt-BR");

export default async function Admin({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirAdmin();
  const { mes } = await searchParams;
  const pedido = mes && /^\d{4}-\d{2}$/.test(mes) ? DateTime.fromFormat(mes, "yyyy-MM", { zone: FUSO }) : null;
  const inicio = (pedido?.isValid ? pedido : DateTime.now().setZone(FUSO)).startOf("month");
  const fim = inicio.plus({ months: 1 });

  const { data, error } = await supabaseAdmin().rpc("uso_ia_por_empresa", {
    p_desde: inicio.toUTC().toISO(),
    p_ate: fim.toUTC().toISO(),
  });
  const linhas = ((data ?? []) as Linha[]).map((l) => ({
    ...l,
    conversas: Number(l.conversas),
    respostas: Number(l.respostas),
    respostas_simulador: Number(l.respostas_simulador),
    tokens_entrada: Number(l.tokens_entrada),
    tokens_saida: Number(l.tokens_saida),
    custo_usd: Number(l.custo_usd),
    custo_simulador_usd: Number(l.custo_simulador_usd),
  }));
  const cotacao = env("COTACAO_DOLAR");
  const total = linhas.reduce((s, l) => s + l.custo_usd + l.custo_simulador_usd, 0);
  const totalConversas = linhas.reduce((s, l) => s + l.conversas, 0);
  const mesTexto = inicio.setLocale("pt-BR").toFormat("LLLL 'de' yyyy");

  return (
    <main className="conteudo" style={{ margin: "0 auto" }}>
      <div className="cabecalho">
        <h1>Gasto de IA por empresa</h1>
        <p className="sutil">
          {mesTexto} · <Link href={`/admin?mes=${inicio.minus({ months: 1 }).toFormat("yyyy-MM")}`}>mês anterior</Link>
          {" · "}
          <Link href={`/admin?mes=${fim.toFormat("yyyy-MM")}`}>próximo mês</Link>
          {" · "}
          <Link href="/painel">voltar ao painel</Link>
        </p>
      </div>

      {error && <div className="aviso erro">Não foi possível ler o uso: {error.message}</div>}

      <div className="grade">
        <section className="cartao">
          <h2>Total do mês</h2>
          <p style={{ fontSize: "1.6rem", fontWeight: 700, margin: "4px 0" }}>{brl(total * cotacao)}</p>
          <p className="sutil">
            {usd(total)} · {num(totalConversas)} conversas atendidas pela IA
          </p>
        </section>
        <section className="cartao">
          <h2>Como ler</h2>
          <p className="sutil">
            Custo estimado pelos tokens que a Anthropic informou em cada resposta e pela tabela de preços do código
            (<code>src/lib/agente/custos.ts</code>), convertido a R$ {cotacao.toFixed(2)} por dólar. A fatura real fica em
            console.anthropic.com. &quot;Testes&quot; é o uso do simulador (também é cobrado).
          </p>
        </section>
      </div>

      <section className="cartao">
        <table>
          <thead>
            <tr>
              <th>Empresa</th>
              <th>Conversas</th>
              <th>Respostas da IA</th>
              <th>Custo (atendimento)</th>
              <th>Custo por conversa</th>
              <th>Testes</th>
              <th>Tokens (entrada / saída)</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.empresa_id}>
                <td>{l.empresa_nome}</td>
                <td data-rotulo="Conversas">{num(l.conversas)}</td>
                <td data-rotulo="Respostas da IA">{num(l.respostas)}</td>
                <td>
                  {brl(l.custo_usd * cotacao)}
                  <br />
                  <span className="sutil">{usd(l.custo_usd)}</span>
                </td>
                <td data-rotulo="Por conversa">{l.conversas ? brl((l.custo_usd * cotacao) / l.conversas) : "—"}</td>
                <td>
                  {brl(l.custo_simulador_usd * cotacao)}
                  <br />
                  <span className="sutil">{num(l.respostas_simulador)} respostas</span>
                </td>
                <td className="sutil">
                  {num(l.tokens_entrada)} / {num(l.tokens_saida)}
                </td>
              </tr>
            ))}
            {linhas.length === 0 && (
              <tr>
                <td colSpan={7} className="sutil">
                  Nenhuma empresa cadastrada ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}
