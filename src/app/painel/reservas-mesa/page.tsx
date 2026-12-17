import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { z } from "zod";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/cripto";
import { agoraMs } from "@/lib/tempo";
import { lerPeriodo } from "@/lib/atendimento/formatos";
import { horariosDoDia, ocupacaoPorHorario, type HorarioReserva } from "@/lib/mesas/regras";
import { regrasDeMesa } from "@/lib/mesas/config";
import { sincronizarReservaMesa } from "@/lib/mesas/google";
import { IrParaData } from "../IrParaData";
import { BotaoEnviar } from "../BotaoEnviar";

/** A reserva é da empresa de quem está logado? (checado pela RLS antes de usar o cliente admin) */
async function reservaDaEmpresa(id: string) {
  const s = await exigirTela("/painel/reservas-mesa");
  const sb = await supabaseUsuario();
  const { data } = await sb.from("reservas_mesa").select("id, status, periodo").eq("id", id).eq("empresa_id", s.empresaId).maybeSingle();
  return data ? { ...data, empresaId: s.empresaId } : null;
}

async function cancelar(form: FormData) {
  "use server";
  const r = await reservaDaEmpresa(String(form.get("id")));
  if (!r) return;
  await supabaseAdmin().rpc("cancelar_reserva_mesa", { p_empresa: r.empresaId, p_reserva: r.id, p_cliente: null, p_motivo: "cancelada no painel" });
  await sincronizarReservaMesa(r.id).catch((e) => console.error("[mesas] google", e));
  revalidatePath("/painel/reservas-mesa");
}

async function marcar(form: FormData) {
  "use server";
  const status = String(form.get("status"));
  if (!["concluida", "nao_compareceu"].includes(status)) return;
  const r = await reservaDaEmpresa(String(form.get("id")));
  if (!r || r.status !== "confirmada") return;
  await supabaseAdmin().from("reservas_mesa").update({ status, google_sync: "pendente" }).eq("id", r.id).eq("empresa_id", r.empresaId);
  await sincronizarReservaMesa(r.id).catch((e) => console.error("[mesas] google", e));
  revalidatePath("/painel/reservas-mesa");
}

/** Reserva por telefone ou no balcão: passa pela mesma trava da IA (sem o limite de grupo, quem decide é a equipe). */
async function reservaManual(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/reservas-mesa");
  const d = z
    .object({
      data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      pessoas: z.coerce.number().int().min(1).max(100),
      nome: z.string().trim().max(120).optional(),
      telefone: z.string().transform((t) => t.replace(/\D/g, "")).pipe(z.string().regex(/^(\d{10,15})?$/)),
      observacao: z.string().trim().max(600).optional(),
    })
    .parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const inicio = DateTime.fromISO(`${d.data}T${d.hora}`, { zone: empresa?.fuso ?? "America/Sao_Paulo" });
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
  const { data, error } = await admin.rpc("criar_reserva_mesa", {
    p_empresa: s.empresaId,
    p_cliente: clienteId,
    p_conversa: null,
    p_inicio: inicio.toISO(),
    p_pessoas: d.pessoas,
    p_chave: sha256(["painel", s.usuarioId, inicio.toISO(), String(d.pessoas), d.nome ?? "", d.telefone, Date.now().toString()].join("|")),
    p_origem: "painel",
    p_nome_cliente: d.nome || null,
    p_observacao: d.observacao || null,
  });
  if (error) throw error;
  const r = data as { resultado: string; reserva?: { id: string } };
  if (r.reserva && (r.resultado === "criado" || r.resultado === "existente")) {
    await sincronizarReservaMesa(r.reserva.id).catch((e) => console.error("[mesas] google", e));
    revalidatePath("/painel/reservas-mesa");
    redirect(`/painel/reservas-mesa?data=${d.data}&aviso=criada`);
  }
  redirect(`/painel/reservas-mesa?data=${d.data}&aviso=${r.resultado}`);
}

const AVISOS: Record<string, { classe: string; texto: string }> = {
  criada: { classe: "ok", texto: "Reserva criada." },
  lotado: { classe: "erro", texto: "Lotado: não há mesa livre para esse grupo nesse horário." },
  sem_mesa: { classe: "erro", texto: "Nenhuma mesa comporta esse grupo. Aumente os lugares de uma mesa em Mesas ou junte mesas." },
  invalido: { classe: "erro", texto: "Não deu para reservar: o restaurante está fechado nesse horário (bloqueio)." },
};

const SELO: Record<string, { classe: string; texto: string }> = {
  confirmada: { classe: "acao", texto: "Confirmada" },
  cancelada: { classe: "", texto: "Cancelada" },
  concluida: { classe: "ok", texto: "Concluída" },
  nao_compareceu: { classe: "erro", texto: "Não veio" },
};

export default async function ReservasMesa({ searchParams }: { searchParams: Promise<{ data?: string; aviso?: string }> }) {
  const s = await exigirTela("/painel/reservas-mesa");
  const sb = await supabaseUsuario();
  const { data: dataParam, aviso } = await searchParams;
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const hoje = DateTime.now().setZone(fuso).toISODate()!;
  const data = dataParam && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) ? dataParam : hoje;
  const dia = DateTime.fromISO(data, { zone: fuso });
  const faixa = `[${dia.startOf("day").toISO()},${dia.endOf("day").plus({ hours: 6 }).toISO()})`;

  const [{ data: mesas }, { data: horarios }, { data: cfg }, { data: reservas }] = await Promise.all([
    sb.from("mesas").select("id, nome, lugares, quantidade, ativo").eq("empresa_id", s.empresaId).order("lugares"),
    sb.from("mesa_horarios").select("dia_semana, inicio, fim").eq("empresa_id", s.empresaId),
    sb.from("config_ia").select("*").eq("empresa_id", s.empresaId).single(),
    sb
      .from("reservas_mesa")
      .select("id, mesa_id, periodo, pessoas, status, origem, nome_cliente, observacao, cliente_confirmou_em, cancelada_motivo, mesas(nome), clientes(nome, telefone)")
      .eq("empresa_id", s.empresaId)
      .overlaps("periodo", faixa)
      .limit(300),
  ]);
  const regras = regrasDeMesa(cfg ?? {});
  const ativas = (mesas ?? []).filter((m) => m.ativo);
  const lista = (reservas ?? [])
    .map((r) => ({ ...r, ...lerPeriodo(r.periodo as string) }))
    .filter((r) => DateTime.fromJSDate(r.inicio, { zone: fuso }).toISODate() === data)
    .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  const confirmadas = lista.filter((r) => r.status === "confirmada");
  const ocupando = (reservas ?? [])
    .filter((r) => r.status === "confirmada")
    .map((r) => ({ mesa_id: r.mesa_id as string, ...lerPeriodo(r.periodo as string) }));
  const grade = ocupacaoPorHorario(ativas, ocupando, horariosDoDia(data, (horarios ?? []) as HorarioReserva[], regras.intervaloMin, fuso), regras.duracaoMin);
  const pessoasNoDia = confirmadas.reduce((n, r) => n + r.pessoas, 0);
  const agora = agoraMs();
  const msg = aviso ? AVISOS[aviso] : undefined;
  const outroDia = (n: number) => dia.plus({ days: n }).toISODate();

  if (ativas.length === 0) {
    return (
      <>
        <div className="cabecalho">
          <h1>Reservas de mesa</h1>
        </div>
        <section className="cartao">
          <p>
            Cadastre as mesas e os horários de reserva em <Link href="/painel/mesas">Mesas</Link> para a IA começar a reservar.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <div className="cabecalho">
        <h1>Reservas de mesa</h1>
        <p className="sutil">
          <span style={{ textTransform: "capitalize" }}>{dia.setLocale("pt-BR").toFormat("cccc, dd/MM")}</span> · {confirmadas.length}{" "}
          {confirmadas.length === 1 ? "reserva" : "reservas"}, {pessoasNoDia} {pessoasNoDia === 1 ? "pessoa" : "pessoas"}. Cada reserva segura
          a mesa por {regras.duracaoMin} minutos.
        </p>
        <nav className="abas" aria-label="Dia">
          <a href={`?data=${outroDia(-1)}`}>← Anterior</a>
          <a href="?" aria-current={data === hoje ? "page" : undefined}>
            Hoje
          </a>
          <a href={`?data=${outroDia(1)}`}>Próximo →</a>
        </nav>
        <IrParaData parametro="data" valor={data} />
      </div>
      {msg && <div className={`aviso ${msg.classe}`}>{msg.texto}</div>}

      <section className="cartao">
        <h2>Ocupação por horário</h2>
        {grade.length === 0 ? (
          <p className="sutil">
            Sem horários de reserva neste dia da semana. Ajuste em <Link href="/painel/mesas">Mesas</Link>.
          </p>
        ) : (
          <>
            <div className="grade-ocupacao" role="table" aria-label="Mesas ocupadas por horário">
              <div role="row" className="go-linha" style={{ gridTemplateColumns: `150px repeat(${grade.length}, minmax(52px, 1fr))`, minWidth: 150 + grade.length * 55 }}>
                <span role="columnheader" className="go-quarto" />
                {grade.map((g) => (
                  <span role="columnheader" key={g.horario.toMillis()} className="go-dia">
                    {g.horario.toFormat("HH:mm")}
                  </span>
                ))}
              </div>
              {ativas.map((m) => (
                <div role="row" className="go-linha" key={m.id} style={{ gridTemplateColumns: `150px repeat(${grade.length}, minmax(52px, 1fr))`, minWidth: 150 + grade.length * 55 }}>
                  <span role="rowheader" className="go-quarto">
                    {m.nome}
                    <small>
                      {m.quantidade} × {m.lugares} lugares
                    </small>
                  </span>
                  {grade.map((g) => {
                    const ocupadas = g.porMesa.get(m.id) ?? 0;
                    const nivel = ocupadas === 0 ? "livre" : ocupadas >= m.quantidade ? "lotado" : "parcial";
                    return (
                      <span
                        role="cell"
                        key={g.horario.toMillis()}
                        className={`go-celula ${nivel}`}
                        title={`${m.nome} às ${g.horario.toFormat("HH:mm")}: ${ocupadas} de ${m.quantidade} ocupadas`}
                      >
                        {ocupadas}/{m.quantidade}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
            <p className="sutil legenda-ocupacao">
              <span className="mini-cel livre" /> livre <span className="mini-cel parcial" /> com vaga <span className="mini-cel lotado" /> lotado ·
              cada coluna mostra as mesas ocupadas por quem chega nesse horário ou ainda está à mesa
            </p>
          </>
        )}
      </section>

      <section className="cartao">
        <h2>Reservas do dia</h2>
        {lista.length === 0 ? (
          <p className="sutil">Nenhuma reserva neste dia.</p>
        ) : (
          <div className="tabela-rolavel">
            <table>
              <thead>
                <tr>
                  <th>Horário</th>
                  <th>Cliente</th>
                  <th>Pessoas</th>
                  <th>Mesa</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.map((r) => {
                  const cliente = r.clientes as unknown as { nome: string | null; telefone: string } | null;
                  const selo = SELO[r.status];
                  return (
                    <tr key={r.id} className={r.status === "cancelada" ? "apagada" : undefined}>
                      <td>
                        <strong>{DateTime.fromJSDate(r.inicio, { zone: fuso }).toFormat("HH:mm")}</strong>
                      </td>
                      <td>
                        <strong>{r.nome_cliente ?? cliente?.nome ?? "Cliente"}</strong>
                        <div className="sutil">{cliente ? `+${cliente.telefone}` : r.origem === "painel" ? "feita no painel" : ""}</div>
                        {r.observacao && <div className="sutil">Obs.: {r.observacao}</div>}
                      </td>
                      <td data-rotulo="Pessoas">{r.pessoas}</td>
                      <td data-rotulo="Mesa">{(r.mesas as unknown as { nome: string }).nome}</td>
                      <td>
                        {selo && <span className={`selo ${selo.classe}`}>{selo.texto}</span>}
                        {r.cliente_confirmou_em && <div className="sutil">cliente confirmou</div>}
                        {r.status === "cancelada" && r.cancelada_motivo && <div className="sutil">{r.cancelada_motivo}</div>}
                      </td>
                      <td className="acoes-celula">
                        {r.status === "confirmada" && (
                          <div className="acoes">
                            {r.inicio.getTime() <= agora && (
                              <>
                                <form action={marcar}>
                                  <input type="hidden" name="id" value={r.id} />
                                  <input type="hidden" name="status" value="concluida" />
                                  <button className="secundario" type="submit">
                                    Veio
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
                            <form action={cancelar}>
                              <input type="hidden" name="id" value={r.id} />
                              <BotaoEnviar className="perigo" pendente="Cancelando...">
                                Cancelar
                              </BotaoEnviar>
                            </form>
                          </div>
                        )}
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
        <p className="sutil">Para reservas por telefone ou no balcão. Ocupa a mesa e a IA deixa de oferecer a vaga.</p>
        <form action={reservaManual}>
          <div className="linha">
            <div className="estreito">
              <label htmlFor="data">Dia</label>
              <input id="data" name="data" type="date" min={hoje} defaultValue={data >= hoje ? data : hoje} required />
            </div>
            <div className="estreito">
              <label htmlFor="hora">Horário</label>
              <input id="hora" name="hora" type="time" step={900} required />
            </div>
            <div className="estreito">
              <label htmlFor="pessoas">Pessoas</label>
              <input id="pessoas" name="pessoas" type="number" min={1} max={100} defaultValue={2} required />
            </div>
          </div>
          <div className="linha">
            <div>
              <label htmlFor="nome">Nome</label>
              <input id="nome" name="nome" maxLength={120} />
            </div>
            <div>
              <label htmlFor="telefone">WhatsApp (opcional)</label>
              <input id="telefone" name="telefone" inputMode="tel" placeholder="55 11 99999-9999" />
            </div>
          </div>
          <label htmlFor="observacao">Observação (opcional)</label>
          <input id="observacao" name="observacao" maxLength={600} placeholder="Aniversário, cadeirinha de bebê..." />
          <p className="sutil" style={{ marginTop: 6 }}>Com WhatsApp, o cliente recebe o lembrete antes do horário.</p>
          <div style={{ marginTop: 12 }}>
            <BotaoEnviar pendente="Reservando...">Criar reserva</BotaoEnviar>
          </div>
        </form>
      </section>
    </>
  );
}
