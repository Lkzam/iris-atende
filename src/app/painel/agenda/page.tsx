import Link from "next/link";
import { revalidatePath } from "next/cache";
import { agoraMs } from "@/lib/tempo";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DateTime } from "luxon";
import { formatarHorario } from "@/lib/agenda/disponibilidade";
import { formatarPreco, lerPeriodo } from "@/lib/atendimento/formatos";
import { sincronizarAgendamento } from "@/lib/atendimento/sincronizacao";
import { enviarAviso } from "@/lib/atendimento/avisos";

/** O agendamento é da empresa de quem está logado? (checado pela RLS antes de usar o cliente admin) */
async function agendamentoDaEmpresa(id: string) {
  const s = await exigirTela("/painel/agenda");
  const sb = await supabaseUsuario();
  const { data } = await sb.from("agendamentos").select("id, status").eq("id", id).eq("empresa_id", s.empresaId).maybeSingle();
  return data ? { ...data, empresaId: s.empresaId } : null;
}

async function cancelar(form: FormData) {
  "use server";
  const a = await agendamentoDaEmpresa(String(form.get("id")));
  if (!a) return;
  await supabaseAdmin().rpc("cancelar_agendamento", { p_empresa: a.empresaId, p_agendamento: a.id, p_cliente: null });
  await sincronizarAgendamento(a.id).catch((e) => console.error("[agenda] google", e));
  revalidatePath("/painel/agenda");
}

async function marcar(form: FormData) {
  "use server";
  const status = String(form.get("status"));
  if (!["concluido", "faltou"].includes(status)) return;
  const a = await agendamentoDaEmpresa(String(form.get("id")));
  if (!a || a.status !== "confirmado") return;
  await supabaseAdmin().from("agendamentos").update({ status }).eq("id", a.id).eq("empresa_id", a.empresaId);
  revalidatePath("/painel/agenda");
}

/** Pix pela conversa: o dono confere no app do banco e marca aqui (ou desfaz). */
async function pixRecebido(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/agenda");
  const sb = await supabaseUsuario();
  const { data: a } = await sb
    .from("agendamentos")
    .select("id, forma_pagamento, google_sync")
    .eq("id", String(form.get("id")))
    .eq("empresa_id", s.empresaId)
    .maybeSingle();
  if (!a || a.forma_pagamento !== "pix") return;
  const recebido = form.get("recebido") === "1";
  await supabaseAdmin()
    .from("agendamentos")
    .update({
      pagamento_confirmado_em: recebido ? new Date().toISOString() : null,
      pagamento_confirmado_por: recebido ? s.usuarioId : null,
      // Reescreve a descrição do evento no Google com o status do Pix.
      ...(a.google_sync === "ok" ? { google_sync: "pendente" } : {}),
    })
    .eq("id", a.id)
    .eq("empresa_id", s.empresaId);
  if (a.google_sync === "ok") await sincronizarAgendamento(a.id).catch((e) => console.error("[agenda] google", e));
  revalidatePath("/painel/agenda");
}

async function reenviar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/agenda");
  const sb = await supabaseUsuario();
  const { data } = await sb.from("notificacoes").select("id").eq("id", String(form.get("id"))).eq("empresa_id", s.empresaId).maybeSingle();
  if (data) await enviarAviso(data.id);
  revalidatePath("/painel/agenda");
}

const SELO: Record<string, { classe: string; texto: string }> = {
  confirmado: { classe: "acao", texto: "Confirmado" },
  cancelado: { classe: "", texto: "Cancelado" },
  concluido: { classe: "ok", texto: "Concluído" },
  faltou: { classe: "alerta", texto: "Faltou" },
};

export default async function Agenda({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const s = await exigirTela("/painel/agenda");
  const { dias } = await searchParams;
  const janela = Math.min(Math.max(Number(dias) || 14, 1), 90);
  const sb = await supabaseUsuario();
  const inicio = new Date(agoraMs() - 86_400_000);
  const fim = new Date(agoraMs() + janela * 86_400_000);
  const [{ data: empresa }, { data: agendamentos }, { data: avisos }] = await Promise.all([
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
    sb
      .from("agendamentos")
      .select("id, periodo, status, preco_centavos, origem, observacao, forma_pagamento, pagamento_confirmado_em, lembrete_enviado_em, lembrete_erro, cliente_confirmou_em, google_sync, google_erro, clientes(nome, telefone), servicos(nome, tipo_preco), profissionais(nome)")
      .eq("empresa_id", s.empresaId)
      .overlaps("periodo", `[${inicio.toISOString()},${fim.toISOString()})`)
      .limit(500),
    sb
      .from("notificacoes")
      .select("id, tipo, texto, erro, tentativas, criado_em")
      .eq("empresa_id", s.empresaId)
      .eq("status", "erro")
      .order("criado_em", { ascending: false })
      .limit(10),
  ]);
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const lista = (agendamentos ?? [])
    .map((a) => ({ ...a, ...lerPeriodo(a.periodo as string) }))
    .sort((x, y) => x.inicio.getTime() - y.inicio.getTime());
  const porDia = new Map<string, typeof lista>();
  for (const a of lista) {
    const dia = DateTime.fromJSDate(a.inicio, { zone: fuso }).toISODate()!;
    porDia.set(dia, [...(porDia.get(dia) ?? []), a]);
  }
  const agora = agoraMs();
  const pixAConferir = lista.filter((a) => a.forma_pagamento === "pix" && a.status !== "cancelado" && !a.pagamento_confirmado_em).length;

  return (
    <>
      <div className="cabecalho com-acao">
        <div>
          <h1>Agenda</h1>
          <p className="sutil">Próximos {janela} dias.</p>
        </div>
        <Link href="/painel/agenda/novo" className="botao destaque">
          Novo agendamento
        </Link>
      </div>
      <div className="cabecalho">
        <nav className="abas" aria-label="Período">
          {[7, 14, 30, 60].map((d) => (
            <a key={d} href={`?dias=${d}`} aria-current={d === janela ? "page" : undefined}>
              {d} dias
            </a>
          ))}
        </nav>
      </div>

      {pixAConferir > 0 && (
        <div className="aviso">
          {pixAConferir === 1 ? "1 agendamento com Pix a conferir" : `${pixAConferir} agendamentos com Pix a conferir`}. Confira no app do banco e
          marque <strong>Pix recebido</strong> em cada um. A IA nunca confirma pagamento.
        </div>
      )}

      {(avisos ?? []).length > 0 && (
        <section className="cartao">
          <h2>Avisos que não foram entregues</h2>
          <table>
            <tbody>
              {avisos!.map((n) => (
                <tr key={n.id}>
                  <td>
                    {n.texto}
                    <div className="sutil">
                      {n.erro} ({n.tentativas} tentativas)
                    </div>
                  </td>
                  <td>
                    <form action={reenviar}>
                      <input type="hidden" name="id" value={n.id} />
                      <button className="secundario" type="submit">
                        Reenviar
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {porDia.size === 0 && (
        <section className="cartao">
          <p className="sutil">Nenhum agendamento nesse período.</p>
        </section>
      )}

      {[...porDia.entries()].map(([dia, itens]) => (
        <section className="cartao" key={dia}>
          <h2 style={{ textTransform: "capitalize" }}>{DateTime.fromISO(dia, { zone: fuso }).setLocale("pt-BR").toFormat("cccc, dd/MM")}</h2>
          <table>
            <tbody>
              {itens.map((a) => {
                const cliente = a.clientes as unknown as { nome: string | null; telefone: string };
                const servico = a.servicos as unknown as { nome: string; tipo_preco: string };
                const prof = a.profissionais as unknown as { nome: string };
                return (
                  <tr key={a.id}>
                    <td className="hora" style={{ whiteSpace: "nowrap", fontWeight: 650 }}>
                      {formatarHorario(a.inicio, fuso)}–{formatarHorario(a.fim, fuso)}
                    </td>
                    <td>
                      <strong>{cliente.nome ?? `+${cliente.telefone}`}</strong> <span className="sutil">+{cliente.telefone}</span>
                      <div className="sutil">
                        {servico.nome} · {prof.nome} · {formatarPreco(servico.tipo_preco, a.preco_centavos)}
                        {a.forma_pagamento === "presencial" ? " · paga no local" : ""}
                        {a.google_sync === "erro" ? ` · Google: ${a.google_erro ?? "erro"}` : ""}
                        {a.origem === "painel" ? " · marcado pela equipe" : ""}
                      </div>
                      {a.observacao && <div className="sutil">📝 {a.observacao}</div>}
                      {a.status === "confirmado" && (a.cliente_confirmou_em || a.lembrete_enviado_em || a.lembrete_erro) && (
                        <div className="sutil">
                          {a.cliente_confirmou_em ? (
                            <span className="selo ok">Cliente confirmou</span>
                          ) : a.lembrete_enviado_em ? (
                            <>⏰ Lembrete enviado {DateTime.fromISO(a.lembrete_enviado_em, { zone: fuso }).toFormat("dd/MM 'às' HH:mm")}, sem resposta ainda</>
                          ) : (
                            <>⏰ Lembrete não saiu: {a.lembrete_erro}</>
                          )}
                        </div>
                      )}
                      {a.forma_pagamento === "pix" && a.status !== "cancelado" && (
                        <form action={pixRecebido} className="linha-pix">
                          <input type="hidden" name="id" value={a.id} />
                          {a.pagamento_confirmado_em ? (
                            <>
                              <span className="selo ok">Pix recebido</span>{" "}
                              <span className="sutil">conferido em {DateTime.fromISO(a.pagamento_confirmado_em, { zone: fuso }).toFormat("dd/MM HH:mm")}</span>{" "}
                              <input type="hidden" name="recebido" value="0" />
                              <button type="submit" className="link">desfazer</button>
                            </>
                          ) : (
                            <>
                              <span className="selo alerta">Pix a conferir</span>{" "}
                              <span className="sutil">veja no app do banco antes de marcar; comprovante por foto pode ser falso</span>{" "}
                              <input type="hidden" name="recebido" value="1" />
                              <button type="submit" className="secundario">Pix recebido</button>
                            </>
                          )}
                        </form>
                      )}
                    </td>
                    <td>
                      <span className={`selo ${SELO[a.status]?.classe ?? ""}`}>{SELO[a.status]?.texto ?? a.status}</span>
                    </td>
                    <td className="acoes-celula">
                      <div className="acoes">
                      {a.status === "confirmado" && a.fim.getTime() > agora && (
                        <form action={cancelar}>
                          <input type="hidden" name="id" value={a.id} />
                          <button className="perigo" type="submit">
                            Cancelar
                          </button>
                        </form>
                      )}
                      {a.status === "confirmado" && a.inicio.getTime() <= agora && (
                        <>
                          <form action={marcar}>
                            <input type="hidden" name="id" value={a.id} />
                            <input type="hidden" name="status" value="concluido" />
                            <button className="secundario" type="submit">
                              Concluído
                            </button>
                          </form>{" "}
                          <form action={marcar}>
                            <input type="hidden" name="id" value={a.id} />
                            <input type="hidden" name="status" value="faltou" />
                            <button className="secundario" type="submit">
                              Faltou
                            </button>
                          </form>
                        </>
                      )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
