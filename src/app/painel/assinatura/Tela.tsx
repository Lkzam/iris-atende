import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { temEnv } from "@/lib/env";
import { assinaturaDaEmpresa, precosDosPlanos, tetoDaEmpresa } from "@/lib/assinatura/servidor";
import { PLANOS } from "@/lib/acesso";
import { OpcoesPlano } from "@/app/OpcoesPlano";
import { cobrancaEmAberto } from "@/lib/assinatura/asaas";
import { FormAssinar } from "./FormAssinar";
import { jaPaguei, trocarPlano } from "./acoes";
import { BotaoCancelar } from "./BotaoCancelar";

const DATA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

const TITULO: Record<string, string> = {
  isenta: "Conta sem cobrança",
  teste: "Teste grátis",
  ativa: "Assinatura ativa",
  tolerancia: "Assinatura vencida",
  bloqueada: "Atendimento pausado",
};

const CONFERIDO: Record<string, { classe: string; texto: string }> = {
  ok: { classe: "ok", texto: "Pagamento confirmado. Obrigado! A IA já está liberada." },
  nada: { classe: "", texto: "Ainda não encontramos pagamento confirmado. PIX costuma confirmar em minutos; boleto pode levar até 3 dias úteis." },
  erro: { classe: "erro", texto: "Não foi possível conferir agora. Tente de novo em alguns minutos." },
};

/** Tela de assinatura. Também aparece no lugar de qualquer página do painel quando a conta está bloqueada. */
const PLANO_AVISO: Record<string, { classe: string; texto: string }> = {
  ok: { classe: "ok", texto: "Plano trocado. O menu já mostra as telas do plano novo e a próxima cobrança vem com o valor novo." },
  asaas: { classe: "", texto: "Plano trocado no painel, mas não deu para atualizar o valor no Asaas agora. Fale com o suporte para acertar a cobrança." },
  erro: { classe: "erro", texto: "Não foi possível trocar o plano agora. Tente de novo em alguns minutos." },
};

export async function TelaAssinatura({
  conferido,
  criada,
  cancelada,
  plano,
}: {
  conferido?: string;
  criada?: boolean;
  cancelada?: string;
  plano?: string;
}) {
  const s = await exigirEmpresa();
  const a = await assinaturaDaEmpresa(s.empresaId);
  if (!a) {
    return (
      <section className="cartao">
        <h2>Assinatura</h2>
        <p className="sutil">A cobrança ainda não está configurada. Seu atendimento segue normal.</p>
      </section>
    );
  }
  const { situacao: st } = a;
  const sb = await supabaseUsuario();
  const { data: pagamentos } = await sb
    .from("pagamentos")
    .select("id, valor_centavos, pago_em, pago_ate_depois")
    .eq("empresa_id", s.empresaId)
    .order("pago_em", { ascending: false })
    .limit(12);
  const cobranca =
    a.asaasSubscriptionId && temEnv("ASAAS_API_KEY")
      ? await cobrancaEmAberto(a.asaasSubscriptionId).catch((e) => {
          console.error("[assinatura] cobrança em aberto", e);
          return null;
        })
      : null;
  const aviso = conferido ? CONFERIDO[conferido] : null;
  const teto = await tetoDaEmpresa(s.empresaId);
  const precos = await precosDosPlanos();
  const planoAtual = s.plano ?? "completo";
  const avisoPlano = plano ? PLANO_AVISO[plano] : null;

  return (
    <>
      {aviso && <div className={`aviso ${aviso.classe}`}>{aviso.texto}</div>}
      {avisoPlano && <div className={`aviso ${avisoPlano.classe}`}>{avisoPlano.texto}</div>}
      {criada && !aviso && <div className="aviso ok">Cobrança criada. Pague pelo botão abaixo; a liberação é automática.</div>}
      {cancelada === "1" && <div className="aviso ok">Assinatura cancelada. Nada mais será cobrado; o que já foi pago continua valendo.</div>}
      {cancelada === "erro" && <div className="aviso erro">Não foi possível cancelar agora. Tente de novo em alguns minutos.</div>}

      <section className="cartao">
        <h2>{TITULO[st.estado]}</h2>
        {st.estado === "bloqueada" ? (
          <div className="aviso erro">
            {st.bloqueioManual
              ? `A conta foi pausada: ${st.motivo} Fale com o suporte.`
              : `A assinatura venceu em ${DATA.format(st.validade)} e a IA parou de responder no WhatsApp. As mensagens dos clientes continuam chegando no painel. Assim que o pagamento for confirmado, tudo volta sozinho.`}
          </div>
        ) : st.estado === "tolerancia" ? (
          <div className="aviso erro">
            Venceu em {DATA.format(st.validade)}. A IA continua atendendo até {DATA.format(st.bloqueiaEm)}; depois disso ela pausa até o pagamento.
          </div>
        ) : st.estado === "teste" ? (
          <p>
            Seu teste grátis vai até <strong>{DATA.format(st.validade)}</strong>. Assine antes para a IA não parar.
          </p>
        ) : st.estado === "ativa" ? (
          <p>
            <span className="selo ok">em dia</span> Pago até <strong>{DATA.format(st.validade)}</strong>.{" "}
            {a.asaasSubscriptionId ? "A renovação é automática todo mês." : "Sem renovação automática: assine de novo antes dessa data para a IA não parar."}
          </p>
        ) : (
          <p className="sutil">Esta conta não tem cobrança.</p>
        )}
        {st.estado !== "isenta" && (
          <p className="sutil">
            Plano <strong>{PLANOS.find((p) => p.id === planoAtual)?.nome}</strong>: <strong>{REAIS.format(a.valorMensalCentavos / 100)}/mês</strong>,
            com IA no WhatsApp, Google Agenda e lembretes.
          </p>
        )}
        {teto && (
          <p className="sutil">
            Uso da IA neste mês: <strong>{Math.min(teto.pct, 100)}%</strong> do limite do plano. O limite zera todo dia 1.
          </p>
        )}
      </section>

      <section className="cartao" id="plano">
        <h2>Plano</h2>
        <p className="sutil">
          O plano define o que aparece no painel e o que a IA faz. Pode trocar quando quiser: o valor novo vale a partir da próxima
          cobrança (e da que estiver em aberto).
        </p>
        {s.papel === "dono" ? (
          <form action={trocarPlano}>
            <OpcoesPlano precos={precos} atual={planoAtual} />
            <div style={{ marginTop: 12 }}>
              <button type="submit">Trocar plano</button>
            </div>
          </form>
        ) : (
          <p>Só o dono da conta troca o plano.</p>
        )}
      </section>

      {st.estado !== "isenta" && !st.bloqueioManual && (
        <section className="cartao">
          <h2>Pagamento</h2>
          {!a.asaasSubscriptionId ? (
            <FormAssinar email={s.email ?? ""} />
          ) : (
            <>
              {cobranca ? (
                <p>
                  Cobrança em aberto: <strong>{REAIS.format(cobranca.valor)}</strong>, vencimento {DATA.format(new Date(`${cobranca.vencimento}T12:00:00-03:00`))}.
                </p>
              ) : (
                <p className="sutil">Nenhuma cobrança em aberto agora. A próxima chega por e-mail perto do vencimento.</p>
              )}
              <div className="linha" style={{ gap: 12, alignItems: "center" }}>
                {cobranca && (
                  <a className="botao" href={cobranca.url} target="_blank" rel="noopener noreferrer">
                    Pagar agora ↗
                  </a>
                )}
                <form action={jaPaguei}>
                  <button type="submit" className="secundario">
                    Já paguei, conferir
                  </button>
                </form>
                {s.papel === "dono" && <BotaoCancelar ate={DATA.format(st.bloqueiaEm)} />}
              </div>
            </>
          )}
        </section>
      )}

      {pagamentos && pagamentos.length > 0 && (
        <section className="cartao">
          <h2>Pagamentos</h2>
          <table>
            <thead>
              <tr>
                <th>Pago em</th>
                <th>Valor</th>
                <th>Liberou até</th>
              </tr>
            </thead>
            <tbody>
              {pagamentos.map((p) => (
                <tr key={p.id}>
                  <td>{DATA.format(new Date(p.pago_em))}</td>
                  <td data-rotulo="Valor">{REAIS.format(p.valor_centavos / 100)}</td>
                  <td data-rotulo="Liberou até">{DATA.format(new Date(p.pago_ate_depois))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
