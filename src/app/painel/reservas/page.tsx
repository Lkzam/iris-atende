import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { z } from "zod";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/cripto";
import { centavosEmReais, dataCurta, noitesEntre, ocupacaoPorDia, valoresDaReserva } from "@/lib/reservas/regras";
import { sincronizarReserva } from "@/lib/reservas/google";
import { fechamentosDaPousada } from "@/lib/reservas/fechamento";
import { noitesFechadas } from "@/lib/fechamentos";
import { IrParaData } from "../IrParaData";
import { BotaoEnviar } from "../BotaoEnviar";

const DIAS_NA_GRADE = 21;

/** A reserva é da empresa de quem está logado? (checado pela RLS antes de usar o cliente admin) */
async function reservaDaEmpresa(id: string) {
  const s = await exigirTela("/painel/reservas");
  const sb = await supabaseUsuario();
  const { data } = await sb
    .from("reservas")
    .select("id, status, forma_pagamento, pagamento_confirmado_em, entrada")
    .eq("id", id)
    .eq("empresa_id", s.empresaId)
    .maybeSingle();
  return data ? { ...data, empresaId: s.empresaId, usuarioId: s.usuarioId } : null;
}

async function cancelar(form: FormData) {
  "use server";
  const r = await reservaDaEmpresa(String(form.get("id")));
  if (!r) return;
  await supabaseAdmin().rpc("cancelar_reserva", { p_empresa: r.empresaId, p_reserva: r.id, p_cliente: null, p_motivo: "cancelada no painel" });
  await sincronizarReserva(r.id).catch((e) => console.error("[reservas] google", e));
  revalidatePath("/painel/reservas");
}

/** Sinal (ou Pix) conferido no banco pelo dono: a pré-reserva vira confirmada. A IA nunca faz isso. */
async function pagamentoRecebido(form: FormData) {
  "use server";
  const r = await reservaDaEmpresa(String(form.get("id")));
  if (!r || !["aguardando_sinal", "confirmada"].includes(r.status)) return;
  await supabaseAdmin()
    .from("reservas")
    .update({
      status: "confirmada",
      sinal_prazo: null,
      pagamento_confirmado_em: new Date().toISOString(),
      pagamento_confirmado_por: r.usuarioId,
      google_sync: "pendente",
    })
    .eq("id", r.id)
    .eq("empresa_id", r.empresaId)
    .in("status", ["aguardando_sinal", "confirmada"]);
  await sincronizarReserva(r.id).catch((e) => console.error("[reservas] google", e));
  revalidatePath("/painel/reservas");
}

async function marcar(form: FormData) {
  "use server";
  const status = String(form.get("status"));
  if (!["concluida", "nao_compareceu"].includes(status)) return;
  const r = await reservaDaEmpresa(String(form.get("id")));
  if (!r || r.status !== "confirmada") return;
  await supabaseAdmin().from("reservas").update({ status, google_sync: "pendente" }).eq("id", r.id).eq("empresa_id", r.empresaId);
  await sincronizarReserva(r.id).catch((e) => console.error("[reservas] google", e));
  revalidatePath("/painel/reservas");
}

/** Reserva feita por telefone, balcão ou outro site: ocupa o quarto do mesmo jeito (passa pela mesma trava). */
async function reservaManual(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/reservas");
  const d = z
    .object({
      quarto_id: z.uuid(),
      entrada: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      saida: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      hospedes: z.coerce.number().int().min(1).max(30),
      nome: z.string().trim().max(120).optional(),
      telefone: z.string().transform((t) => t.replace(/\D/g, "")).pipe(z.string().regex(/^(\d{10,15})?$/)),
      observacao: z.string().trim().max(600).optional(),
    })
    .parse(Object.fromEntries(form));
  if (d.saida <= d.entrada) redirect("/painel/reservas?aviso=datas");

  const sb = await supabaseUsuario();
  const { data: quarto } = await sb.from("quartos").select("id, diaria_centavos").eq("empresa_id", s.empresaId).eq("id", d.quarto_id).maybeSingle();
  if (!quarto) return;
  const admin = supabaseAdmin();
  let clienteId: string | null = null;
  if (d.telefone) {
    const { data: cliente, error } = await admin
      .from("clientes")
      .upsert({ empresa_id: s.empresaId, telefone: d.telefone }, { onConflict: "empresa_id,telefone" })
      .select("id, nome")
      .single();
    if (error) throw error;
    clienteId = cliente.id;
    if (d.nome && !cliente.nome) await admin.from("clientes").update({ nome: d.nome }).eq("id", cliente.id).eq("empresa_id", s.empresaId);
  }
  const { data: emp } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fusoEmpresa = emp?.fuso ?? "America/Sao_Paulo";
  const fechadas = noitesFechadas(await fechamentosDaPousada(sb, s.empresaId, d.entrada, d.saida, fusoEmpresa), d.entrada, d.saida, fusoEmpresa);
  if (fechadas.length) redirect(`/painel/reservas?aviso=fechado&noites=${fechadas.join(",")}`);
  const { total } = valoresDaReserva(quarto.diaria_centavos, noitesEntre(d.entrada, d.saida), 0);
  const { data, error } = await admin.rpc("criar_reserva", {
    p_empresa: s.empresaId,
    p_quarto: quarto.id,
    p_cliente: clienteId,
    p_conversa: null,
    p_entrada: d.entrada,
    p_saida: d.saida,
    p_hospedes: d.hospedes,
    p_chave: sha256(["painel", s.usuarioId, quarto.id, d.entrada, d.saida, d.nome ?? "", d.telefone, Date.now().toString()].join("|")),
    p_origem: "painel",
    p_status: "confirmada",
    p_valor_centavos: total,
    p_nome_hospede: d.nome || null,
    p_observacao: d.observacao || null,
  });
  if (error) throw error;
  const r = data as { resultado: string; reserva?: { id: string }; noites?: string[]; motivo?: string };
  if (r.resultado === "lotado") redirect(`/painel/reservas?aviso=lotado&noites=${(r.noites ?? []).join(",")}`);
  if (r.resultado === "invalido") redirect("/painel/reservas?aviso=invalido");
  if (r.reserva) await sincronizarReserva(r.reserva.id).catch((e) => console.error("[reservas] google", e));
  revalidatePath("/painel/reservas");
  redirect("/painel/reservas?aviso=criada");
}

const SELO: Record<string, { classe: string; texto: string }> = {
  aguardando_sinal: { classe: "alerta", texto: "Aguardando sinal" },
  confirmada: { classe: "acao", texto: "Confirmada" },
  cancelada: { classe: "", texto: "Cancelada" },
  concluida: { classe: "ok", texto: "Concluída" },
  nao_compareceu: { classe: "erro", texto: "Não compareceu" },
};

export default async function Reservas({ searchParams }: { searchParams: Promise<{ de?: string; aviso?: string; noites?: string }> }) {
  const s = await exigirTela("/painel/reservas");
  const sb = await supabaseUsuario();
  const { de, aviso, noites } = await searchParams;
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const hoje = DateTime.now().setZone(fuso).toISODate()!;
  const inicioGrade = de && /^\d{4}-\d{2}-\d{2}$/.test(de) ? de : hoje;
  const dias = Array.from({ length: DIAS_NA_GRADE }, (_, i) => DateTime.fromISO(inicioGrade).plus({ days: i }).toISODate()!);
  const fimGrade = DateTime.fromISO(inicioGrade).plus({ days: DIAS_NA_GRADE }).toISODate()!;

  const [{ data: quartos }, { data: naGrade }, { data: proximas }, fechamentos] = await Promise.all([
    sb.from("quartos").select("id, nome, quantidade, diaria_centavos, ativo").eq("empresa_id", s.empresaId).order("criado_em"),
    sb
      .from("reservas")
      .select("quarto_id, entrada, saida, status")
      .eq("empresa_id", s.empresaId)
      .in("status", ["aguardando_sinal", "confirmada"])
      .lt("entrada", fimGrade)
      .gt("saida", inicioGrade),
    sb
      .from("reservas")
      .select(
        "id, entrada, saida, hospedes, status, valor_centavos, sinal_centavos, sinal_prazo, forma_pagamento, pagamento_confirmado_em, origem, nome_hospede, observacao, cliente_confirmou_em, cancelada_motivo, quartos(nome), clientes(nome, telefone)",
      )
      .eq("empresa_id", s.empresaId)
      .gte("saida", DateTime.fromISO(hoje).minus({ days: 3 }).toISODate()!)
      .order("entrada")
      .limit(200),
    fechamentosDaPousada(sb, s.empresaId, inicioGrade, fimGrade, fuso),
  ]);
  const diasFechados = new Set(noitesFechadas(fechamentos, inicioGrade, fimGrade, fuso));
  const ativos = (quartos ?? []).filter((q) => q.ativo);
  const ocupacao = ocupacaoPorDia(ativos, naGrade ?? [], dias);
  const lista = proximas ?? [];
  const aguardando = lista.filter((r) => r.status === "aguardando_sinal");
  const outras = lista.filter((r) => r.status !== "aguardando_sinal");
  const anterior = DateTime.fromISO(inicioGrade).minus({ days: DIAS_NA_GRADE }).toISODate()!;

  const avisos: Record<string, { classe: string; texto: string }> = {
    criada: { classe: "ok", texto: "Reserva criada." },
    datas: { classe: "erro", texto: "A saída precisa ser depois da entrada." },
    invalido: { classe: "erro", texto: "Não deu para reservar: confira o quarto e o número de hóspedes." },
    lotado: { classe: "erro", texto: `Lotado nas noites ${(noites ?? "").split(",").filter(Boolean).map(dataCurta).join(", ")}.` },
    fechado: {
      classe: "erro",
      texto: `A pousada está fechada nas noites ${(noites ?? "").split(",").filter(Boolean).map(dataCurta).join(", ")}. Para abrir, remova o fechamento em Quartos.`,
    },
  };
  const msg = aviso ? avisos[aviso] : undefined;

  if (ativos.length === 0) {
    return (
      <>
        <div className="cabecalho">
          <h1>Reservas</h1>
        </div>
        <section className="cartao">
          <p>
            Cadastre os seus quartos em <Link href="/painel/quartos">Quartos</Link> para a IA começar a fazer reservas.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <div className="cabecalho">
        <h1>Reservas</h1>
        <p className="sutil">Ocupação dos quartos e as próximas reservas. Toda reserva, da IA ou feita aqui, passa pela mesma trava: nunca passa do total de quartos.</p>
      </div>
      {msg && <div className={`aviso ${msg.classe}`}>{msg.texto}</div>}

      {aguardando.length > 0 && (
        <div className="aviso">
          {aguardando.length === 1 ? "1 reserva aguardando sinal" : `${aguardando.length} reservas aguardando sinal`}. Confira o Pix no app do
          banco e clique em <strong>Sinal recebido</strong>. Sem isso, ela é cancelada no prazo e o quarto volta a ficar livre.
        </div>
      )}

      <section className="cartao">
        <div className="cabecalho com-acao" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Ocupação</h2>
          <nav className="abas" aria-label="Período">
            <a href={`?de=${anterior}`}>← Anterior</a>
            <a href="?" aria-current={inicioGrade === hoje ? "page" : undefined}>
              Hoje
            </a>
            <a href={`?de=${fimGrade}`}>Próximo →</a>
          </nav>
          <IrParaData parametro="de" valor={inicioGrade} />
        </div>
        <div className="grade-ocupacao" role="table" aria-label="Quartos ocupados por noite">
          <div role="row" className="go-linha">
            <span role="columnheader" className="go-quarto" />
            {dias.map((d) => {
              const dt = DateTime.fromISO(d).setLocale("pt-BR");
              const fds = dt.weekday >= 6;
              return (
                <span role="columnheader" key={d} className={`go-dia${fds ? " fds" : ""}${d === hoje ? " hoje" : ""}`}>
                  <small>{dt.toFormat("ccc").replace(".", "")}</small>
                  {dt.toFormat("dd/MM")}
                </span>
              );
            })}
          </div>
          {ativos.map((q) => (
            <div role="row" className="go-linha" key={q.id}>
              <span role="rowheader" className="go-quarto">
                {q.nome}
                <small>{q.quantidade} {q.quantidade === 1 ? "quarto" : "quartos"}</small>
              </span>
              {dias.map((d) => {
                const ocupados = ocupacao.get(q.id)?.get(d) ?? 0;
                if (diasFechados.has(d)) {
                  return (
                    <span role="cell" key={d} className="go-celula fechado" title={`${dataCurta(d)}: pousada fechada`}>
                      fechado
                    </span>
                  );
                }
                const nivel = ocupados === 0 ? "livre" : ocupados >= q.quantidade ? "lotado" : "parcial";
                return (
                  <span role="cell" key={d} className={`go-celula ${nivel}`} title={`${q.nome} · ${dataCurta(d)}: ${ocupados} de ${q.quantidade} ocupados`}>
                    {ocupados}/{q.quantidade}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        <p className="sutil legenda-ocupacao">
          <span className="mini-cel livre" /> livre <span className="mini-cel parcial" /> com vaga <span className="mini-cel lotado" /> lotado{" "}
          <span className="mini-cel fechado" /> fechado ·
          cada coluna é uma noite (quem sai no dia não ocupa a noite) · sábado e domingo ficam em cinza só para facilitar a leitura
        </p>
      </section>

      <section className="cartao">
        <h2>Próximas reservas</h2>
        {lista.length === 0 ? (
          <p className="sutil">Nenhuma reserva ainda.</p>
        ) : (
          <div className="tabela-rolavel">
            <table>
              <thead>
                <tr>
                  <th>Hóspede</th>
                  <th>Quarto</th>
                  <th>Entrada → saída</th>
                  <th>Valor</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {[...aguardando, ...outras].map((r) => {
                  const cliente = r.clientes as unknown as { nome: string | null; telefone: string } | null;
                  const nome = r.nome_hospede ?? cliente?.nome ?? "Hóspede";
                  const selo = SELO[r.status];
                  const n = noitesEntre(r.entrada, r.saida);
                  const chegou = r.entrada <= hoje;
                  return (
                    <tr key={r.id} className={r.status === "cancelada" ? "apagada" : undefined}>
                      <td>
                        <strong>{nome}</strong>
                        <div className="sutil">
                          {cliente ? `+${cliente.telefone}` : r.origem === "painel" ? "feita no painel" : ""} · {r.hospedes} hóspede(s)
                        </div>
                        {r.observacao && <div className="sutil">Obs.: {r.observacao}</div>}
                      </td>
                      <td>{(r.quartos as unknown as { nome: string }).nome}</td>
                      <td>
                        {dataCurta(r.entrada)} → {dataCurta(r.saida)}
                        <div className="sutil">
                          {n} noite{n > 1 ? "s" : ""}
                        </div>
                      </td>
                      <td>
                        {centavosEmReais(r.valor_centavos)}
                        {r.sinal_centavos > 0 && <div className="sutil">sinal {centavosEmReais(r.sinal_centavos)}</div>}
                      </td>
                      <td>
                        {selo && <span className={`selo ${selo.classe}`}>{selo.texto}</span>}
                        {r.status === "aguardando_sinal" && r.sinal_prazo && (
                          <div className="sutil">
                            até {DateTime.fromISO(r.sinal_prazo, { zone: fuso }).toFormat("dd/MM HH:mm")}
                          </div>
                        )}
                        {r.pagamento_confirmado_em && <div className="sutil">pagamento conferido</div>}
                        {r.cliente_confirmou_em && <div className="sutil">hóspede confirmou</div>}
                        {r.status === "cancelada" && r.cancelada_motivo && <div className="sutil">{r.cancelada_motivo}</div>}
                      </td>
                      <td className="acoes-celula">
                        <div className="acoes">
                          {(r.status === "aguardando_sinal" || (r.status === "confirmada" && r.forma_pagamento === "pix" && !r.pagamento_confirmado_em)) && (
                            <form action={pagamentoRecebido}>
                              <input type="hidden" name="id" value={r.id} />
                              <BotaoEnviar className="secundario" pendente="Salvando...">
                                {r.status === "aguardando_sinal" ? "Sinal recebido" : "Pix recebido"}
                              </BotaoEnviar>
                            </form>
                          )}
                          {r.status === "confirmada" && chegou && (
                            <>
                              <form action={marcar}>
                                <input type="hidden" name="id" value={r.id} />
                                <input type="hidden" name="status" value="concluida" />
                                <button className="secundario" type="submit">
                                  Concluída
                                </button>
                              </form>
                              <form action={marcar}>
                                <input type="hidden" name="id" value={r.id} />
                                <input type="hidden" name="status" value="nao_compareceu" />
                                <button className="secundario" type="submit">
                                  Não veio
                                </button>
                              </form>
                            </>
                          )}
                          {["aguardando_sinal", "confirmada"].includes(r.status) && (
                            <form action={cancelar}>
                              <input type="hidden" name="id" value={r.id} />
                              <BotaoEnviar className="perigo" pendente="Cancelando...">
                                Cancelar
                              </BotaoEnviar>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cartao">
        <h2>Nova reserva manual</h2>
        <p className="sutil">
          Para reservas que chegaram por telefone, no balcão ou por outro site (Booking, Airbnb). Ela ocupa o quarto e a IA deixa de oferecer
          a vaga.
        </p>
        <form action={reservaManual}>
          <div className="linha">
            <div>
              <label htmlFor="quarto_id">Quarto</label>
              <select id="quarto_id" name="quarto_id" required>
                {ativos.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.nome} ({centavosEmReais(q.diaria_centavos)}/noite)
                  </option>
                ))}
              </select>
            </div>
            <div className="estreito">
              <label htmlFor="entrada">Entrada</label>
              <input id="entrada" name="entrada" type="date" min={hoje} required />
            </div>
            <div className="estreito">
              <label htmlFor="saida">Saída</label>
              <input id="saida" name="saida" type="date" min={hoje} required />
            </div>
            <div className="estreito">
              <label htmlFor="hospedes">Hóspedes</label>
              <input id="hospedes" name="hospedes" type="number" min={1} max={30} defaultValue={2} required />
            </div>
          </div>
          <div className="linha">
            <div>
              <label htmlFor="nome">Nome do hóspede</label>
              <input id="nome" name="nome" maxLength={120} />
            </div>
            <div>
              <label htmlFor="telefone">WhatsApp (opcional)</label>
              <input id="telefone" name="telefone" inputMode="tel" placeholder="55 11 99999-9999" />
            </div>
          </div>
          <label htmlFor="observacao">Observação (opcional)</label>
          <input id="observacao" name="observacao" maxLength={600} placeholder="Veio pelo Booking, chega tarde..." />
          <p className="sutil" style={{ marginTop: 6 }}>Com WhatsApp, o hóspede recebe o lembrete antes do check-in.</p>
          <div style={{ marginTop: 12 }}>
            <BotaoEnviar pendente="Reservando...">Criar reserva</BotaoEnviar>
          </div>
        </form>
      </section>
    </>
  );
}
