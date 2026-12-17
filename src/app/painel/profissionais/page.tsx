import { revalidatePath } from "next/cache";
import { DateTime } from "luxon";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { lerPeriodo, numeroDeAviso, periodoTexto } from "@/lib/atendimento/formatos";
import { formatarDataHora } from "@/lib/agenda/disponibilidade";
import { AREAS, lerArea, nomeDaArea } from "@/lib/fechamentos";

const DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const FAIXA = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

/** "09:00-12:00, 13:00-18:00" -> faixas válidas */
function lerFaixas(texto: string): { inicio: string; fim: string }[] {
  return texto
    .split(",")
    .map((t) => t.replace(/\s/g, ""))
    .filter((t) => FAIXA.test(t))
    .map((t) => {
      const [inicio, fim] = t.split("-");
      return { inicio, fim };
    })
    .filter((f) => f.fim > f.inicio);
}

async function adicionarProfissional(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/profissionais");
  const nome = String(form.get("nome") ?? "").trim();
  if (!nome) return;
  const sb = await supabaseUsuario();
  await sb.from("profissionais").insert({ empresa_id: s.empresaId, nome, whatsapp_aviso: numeroDeAviso(String(form.get("whatsapp_aviso") ?? "")) || null });
  revalidatePath("/painel/profissionais");
}

async function salvarProfissional(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/profissionais");
  const sb = await supabaseUsuario();
  const id = String(form.get("id"));
  await sb
    .from("profissionais")
    .update({
      nome: String(form.get("nome")).trim(),
      ativo: form.get("ativo") === "on",
      google_calendar_id: String(form.get("google_calendar_id") ?? "").trim() || null,
      whatsapp_aviso: numeroDeAviso(String(form.get("whatsapp_aviso") ?? "")) || null,
    })
    .eq("empresa_id", s.empresaId)
    .eq("id", id);

  // Serviços que faz
  const servicos = form.getAll("servicos").map(String);
  await sb.from("profissional_servicos").delete().eq("empresa_id", s.empresaId).eq("profissional_id", id);
  if (servicos.length) {
    await sb
      .from("profissional_servicos")
      .insert(servicos.map((servico_id) => ({ empresa_id: s.empresaId, profissional_id: id, servico_id })));
  }

  // Expediente
  const horarios = [1, 2, 3, 4, 5, 6, 7].flatMap((dia) =>
    lerFaixas(String(form.get(`dia_${dia}`) ?? "")).map((f) => ({
      empresa_id: s.empresaId,
      profissional_id: id,
      dia_semana: dia,
      ...f,
    })),
  );
  await sb.from("horarios_trabalho").delete().eq("empresa_id", s.empresaId).eq("profissional_id", id);
  if (horarios.length) await sb.from("horarios_trabalho").insert(horarios);
  revalidatePath("/painel/profissionais");
}

async function adicionarBloqueio(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/profissionais");
  const sb = await supabaseUsuario();
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const inicio = DateTime.fromISO(String(form.get("inicio")), { zone: fuso });
  const fim = DateTime.fromISO(String(form.get("fim")), { zone: fuso });
  if (!inicio.isValid || !fim.isValid || fim <= inicio) return;
  const prof = String(form.get("profissional_id") ?? "");
  await sb.from("bloqueios").insert({
    empresa_id: s.empresaId,
    profissional_id: prof || null,
    area: prof ? "agenda" : lerArea(form.get("area")), // folga de uma pessoa só mexe na agenda
    periodo: periodoTexto(inicio.toJSDate(), fim.toJSDate()),
    motivo: String(form.get("motivo") ?? "").trim() || null,
  });
  revalidatePath("/painel/profissionais");
}

async function removerBloqueio(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/profissionais");
  const sb = await supabaseUsuario();
  await sb.from("bloqueios").delete().eq("empresa_id", s.empresaId).eq("id", String(form.get("id")));
  revalidatePath("/painel/profissionais");
}

export default async function Profissionais() {
  const s = await exigirTela("/painel/profissionais");
  const sb = await supabaseUsuario();
  const [profs, servicos, vinculos, horarios, bloqueios, empresa] = await Promise.all([
    sb.from("profissionais").select("*").eq("empresa_id", s.empresaId).order("nome"),
    sb.from("servicos").select("id, nome, ativo").eq("empresa_id", s.empresaId).order("nome"),
    sb.from("profissional_servicos").select("profissional_id, servico_id").eq("empresa_id", s.empresaId),
    sb.from("horarios_trabalho").select("*").eq("empresa_id", s.empresaId).order("inicio"),
    sb
      .from("bloqueios")
      .select("id, profissional_id, periodo, motivo, area")
      .eq("empresa_id", s.empresaId)
      .overlaps("periodo", `[${new Date().toISOString()},infinity)`),
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
  ]);
  const fuso = empresa.data?.fuso ?? "America/Sao_Paulo";

  return (
    <>
      <div className="cabecalho">
        <h1>Profissionais e horários</h1>
        <p className="sutil">
          Expediente no formato <code>09:00-12:00, 13:00-18:00</code> (deixe vazio no dia de folga). A IA só oferece horários dentro do
          expediente, fora dos agendamentos, das folgas e dos compromissos da Google Agenda. Com o <strong>WhatsApp para avisos</strong>, o profissional recebe o aviso de cada horário marcado, remarcado ou cancelado com ele (a empresa continua recebendo todos).
        </p>
      </div>

      {(profs.data ?? []).map((p) => {
        const meus = new Set((vinculos.data ?? []).filter((v) => v.profissional_id === p.id).map((v) => v.servico_id));
        const faixas = (dia: number) =>
          (horarios.data ?? [])
            .filter((h) => h.profissional_id === p.id && h.dia_semana === dia)
            .map((h) => `${h.inicio.slice(0, 5)}-${h.fim.slice(0, 5)}`)
            .join(", ");
        return (
          <section className="cartao" key={p.id}>
            <form action={salvarProfissional}>
              <input type="hidden" name="id" value={p.id} />
              <div className="linha">
                <div>
                  <label>Nome</label>
                  <input name="nome" defaultValue={p.nome} required />
                </div>
                <div>
                  <label htmlFor={`wa-${p.id}`}>WhatsApp para avisos (opcional)</label>
                  <input
                    id={`wa-${p.id}`}
                    name="whatsapp_aviso"
                    defaultValue={p.whatsapp_aviso ?? ""}
                    placeholder="(11) 99999-9999"
                    inputMode="tel"
                  />
                </div>
                <div>
                  <label>ID da agenda Google (opcional)</label>
                  <input name="google_calendar_id" defaultValue={p.google_calendar_id ?? ""} placeholder="vazio = agenda principal" />
                </div>
                <div className="estreito">
                  <label>
                    <input type="checkbox" name="ativo" defaultChecked={p.ativo} /> Ativo
                  </label>
                </div>
              </div>
              <label>Serviços que faz</label>
              <div className="linha">
                {(servicos.data ?? []).map((sv) => (
                  <label key={sv.id} className="estreito" style={{ fontWeight: 400 }}>
                    <input type="checkbox" name="servicos" value={sv.id} defaultChecked={meus.has(sv.id)} />
                    {sv.nome}
                  </label>
                ))}
              </div>
              <label>Expediente</label>
              <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                {[1, 2, 3, 4, 5, 6, 7].map((dia) => (
                  <div key={dia}>
                    <span className="sutil">{DIAS[dia]}</span>
                    <input name={`dia_${dia}`} defaultValue={faixas(dia)} placeholder="folga" />
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 14 }}>
                <button type="submit">Salvar {p.nome}</button>
              </div>
            </form>
          </section>
        );
      })}

      <section className="cartao">
        <h2>Adicionar profissional</h2>
        <form action={adicionarProfissional} className="linha">
          <div>
            <input name="nome" placeholder="Nome" required />
          </div>
          <div>
            <input name="whatsapp_aviso" placeholder="WhatsApp para avisos (opcional)" inputMode="tel" aria-label="WhatsApp para avisos" />
          </div>
          <div className="estreito">
            <button type="submit">Adicionar</button>
          </div>
        </form>
      </section>

      <section className="cartao">
        <h2>Folgas, feriados e bloqueios</h2>
        <p className="sutil">
          Folga de uma pessoa só tira os horários dela da agenda. Em “Todos”, escolha o que fecha: tudo (agenda, quartos e mesas) ou só uma
          parte, por exemplo a pousada em recesso com o restaurante aberto.
        </p>
        <table>
          <tbody>
            {(bloqueios.data ?? []).map((b) => {
              const { inicio, fim } = lerPeriodo(b.periodo as string);
              const prof = (profs.data ?? []).find((p) => p.id === b.profissional_id);
              return (
                <tr key={b.id}>
                  <td>
                    {formatarDataHora(inicio, fuso)} até {formatarDataHora(fim, fuso)}
                  </td>
                  <td>{prof ? prof.nome : `Todos · ${nomeDaArea(b.area as string)}`}</td>
                  <td>{b.motivo}</td>
                  <td>
                    <form action={removerBloqueio}>
                      <input type="hidden" name="id" value={b.id} />
                      <button className="perigo" type="submit">
                        Remover
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <form action={adicionarBloqueio}>
          <div className="linha">
            <div>
              <label>Início</label>
              <input type="datetime-local" name="inicio" required />
            </div>
            <div>
              <label>Fim</label>
              <input type="datetime-local" name="fim" required />
            </div>
            <div>
              <label>Quem</label>
              <select name="profissional_id" defaultValue="">
                <option value="">Todos</option>
                {(profs.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Se for “Todos”, fecha</label>
              <select name="area" defaultValue="tudo">
                {AREAS.map((a) => (
                  <option key={a.valor} value={a.valor}>
                    {a.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Motivo</label>
              <input name="motivo" placeholder="Feriado, folga..." />
            </div>
            <div className="estreito">
              <button type="submit">Bloquear</button>
            </div>
          </div>
        </form>
      </section>
    </>
  );
}
