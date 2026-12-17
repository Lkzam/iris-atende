import { DateTime } from "luxon";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { lerPeriodo } from "@/lib/atendimento/formatos";
import { limitesDoMes, relatorioDoMes, type AgendamentoDoMes, type Contagem } from "@/lib/relatorio/mes";

export const metadata = { title: "Relatório do mês · Iris Atende" };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

function Barras({ itens }: { itens: { nome: string; quantidade: number; extra?: string }[] }) {
  const maior = Math.max(1, ...itens.map((i) => i.quantidade));
  return (
    <ul className="barras">
      {itens.map((i) => (
        <li key={i.nome}>
          <span>{i.nome}</span>
          <span className="trilho" aria-hidden="true">
            <span style={{ width: `${Math.round((i.quantidade / maior) * 100)}%` }} />
          </span>
          <span className="qtd">
            {i.quantidade}
            {i.extra ? ` · ${i.extra}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

const contagens = (lista: Contagem[]) => lista.slice(0, 8).map((c) => ({ nome: c.nome, quantidade: c.quantidade }));

export default async function Relatorio({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await exigirTela("/painel/relatorio");
  const { mes } = await searchParams;
  const sb = await supabaseUsuario();
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const agora = new Date();
  const { inicio, fim, chave } = limitesDoMes(mes, fuso, agora);
  // Mensagens: só contagem, pelo servidor. A leitura das mensagens pelo login é só de quem tem "conversas" (migração 0017).
  const admin = supabaseAdmin();

  const [{ data: agendamentos }, respostas, clientesNovos, recebidas, alertas] = await Promise.all([
    sb
      .from("agendamentos")
      .select(
        "periodo, status, origem, preco_centavos, forma_pagamento, pagamento_confirmado_em, lembrete_enviado_em, cliente_confirmou_em, servicos(nome), profissionais(nome)",
      )
      .eq("empresa_id", s.empresaId)
      .overlaps("periodo", `[${inicio.toISOString()},${fim.toISOString()})`)
      .limit(5000),
    admin
      .from("mensagens")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", s.empresaId)
      .eq("autor", "ia")
      .eq("status", "enviada")
      .gte("criado_em", inicio.toISOString())
      .lt("criado_em", fim.toISOString()),
    sb
      .from("clientes")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", s.empresaId)
      .gte("criado_em", inicio.toISOString())
      .lt("criado_em", fim.toISOString()),
    admin
      .from("mensagens")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", s.empresaId)
      .eq("autor", "cliente")
      .gte("criado_em", inicio.toISOString())
      .lt("criado_em", fim.toISOString()),
    sb
      .from("classificacoes")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", s.empresaId)
      .eq("alerta", true)
      .gte("criado_em", inicio.toISOString())
      .lt("criado_em", fim.toISOString()),
  ]);

  // Conta no mês em que o horário COMEÇA (um horário que cruza a meia-noite do dia 1 fica no mês de início).
  const lista: AgendamentoDoMes[] = (agendamentos ?? [])
    .map((a) => ({
      status: a.status as AgendamentoDoMes["status"],
      origem: a.origem,
      inicio: lerPeriodo(a.periodo as string).inicio,
      preco_centavos: a.preco_centavos,
      forma_pagamento: a.forma_pagamento,
      pagamento_confirmado_em: a.pagamento_confirmado_em,
      lembrete_enviado_em: a.lembrete_enviado_em,
      cliente_confirmou_em: a.cliente_confirmou_em,
      servico: (a.servicos as unknown as { nome: string }).nome,
      profissional: (a.profissionais as unknown as { nome: string }).nome,
    }))
    .filter((a) => a.inicio >= inicio && a.inicio < fim);
  const r = relatorioDoMes(lista, fuso, agora);

  const mesLocal = DateTime.fromJSDate(inicio, { zone: fuso }).setLocale("pt-BR");
  const anterior = mesLocal.minus({ months: 1 }).toFormat("yyyy-MM");
  const proximo = mesLocal.plus({ months: 1 });
  const temProximo = proximo.toJSDate() <= agora;
  const mesAtual = chave === limitesDoMes(undefined, fuso, agora).chave;

  return (
    <>
      <div className="cabecalho">
        <h1 style={{ textTransform: "capitalize" }}>Relatório de {mesLocal.toFormat("LLLL 'de' yyyy")}</h1>
        <p className="sutil">
          Horários marcados para este mês{mesAtual ? ", até agora" : ""}.
        </p>
        <nav className="abas" aria-label="Mês">
          <a href={`?mes=${anterior}`}>← {mesLocal.minus({ months: 1 }).toFormat("LLL/yy")}</a>
          {!mesAtual && <a href="?">Mês atual</a>}
          {temProximo && <a href={`?mes=${proximo.toFormat("yyyy-MM")}`}>{proximo.toFormat("LLL/yy")} →</a>}
        </nav>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span className="valor">{r.agendados}</span>
          <span className="rotulo">agendamentos</span>
          <span className="detalhe">
            {r.pelaIa} pela IA{r.agendados ? ` (${pct(r.pelaIa / r.agendados)})` : ""}
          </span>
        </div>
        <div className="kpi">
          <span className="valor">{r.taxaFaltas === null ? "–" : pct(r.taxaFaltas)}</span>
          <span className="rotulo">de faltas</span>
          <span className="detalhe">
            {r.faltas} falta{r.faltas === 1 ? "" : "s"} · {r.cancelados} cancelado{r.cancelados === 1 ? "" : "s"}
          </span>
        </div>
        <div className="kpi">
          <span className="valor">{recebidas.count ?? 0}</span>
          <span className="rotulo">mensagens recebidas</span>
          <span className="detalhe">
            {alertas.count ?? 0} passada{alertas.count === 1 ? "" : "s"} para a equipe
          </span>
        </div>
        <div className="kpi">
          <span className="valor">{respostas.count ?? 0}</span>
          <span className="rotulo">respostas da IA</span>
          <span className="detalhe">{clientesNovos.count ?? 0} clientes novos</span>
        </div>
        <div className="kpi">
          <span className="valor">{r.lembretesEnviados}</span>
          <span className="rotulo">lembretes enviados</span>
          <span className="detalhe">{r.confirmaramPeloLembrete} confirmaram pelo WhatsApp</span>
        </div>
      </div>

      {r.semMarcacao > 0 && (
        <div className="aviso">
          {r.semMarcacao === 1 ? "1 horário já passou" : `${r.semMarcacao} horários já passaram`} sem ninguém marcar{" "}
          <strong>Concluído</strong> ou <strong>Faltou</strong> na Agenda. Marcar deixa a taxa de faltas certa.
        </div>
      )}

      {r.agendados === 0 ? (
        <section className="cartao">
          <p className="sutil">Nenhum agendamento neste mês.</p>
        </section>
      ) : (
        <div className="grade">
          <section className="cartao">
            <h2>Serviços mais pedidos</h2>
            <Barras itens={contagens(r.porServico)} />
          </section>
          <section className="cartao">
            <h2>Por profissional</h2>
            <Barras itens={contagens(r.porProfissional)} />
          </section>
          <section className="cartao">
            <h2>Horários mais procurados</h2>
            <Barras itens={r.porHora.slice(0, 8).map((h) => ({ nome: `${String(h.hora).padStart(2, "0")}h`, quantidade: h.quantidade }))} />
          </section>
          <section className="cartao">
            <h2>Dias da semana</h2>
            <Barras itens={DIAS.map((nome, i) => ({ nome, quantidade: r.porDiaDaSemana[i] }))} />
          </section>
        </div>
      )}
    </>
  );
}
