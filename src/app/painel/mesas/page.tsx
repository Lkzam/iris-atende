import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { opcoesDeHora, TURNOS, turnosDoFormulario } from "@/lib/horarios/turnos";
import { regrasDeMesa } from "@/lib/mesas/config";
import { Fechamentos } from "../Fechamentos";
import { BotaoEnviar } from "../BotaoEnviar";

const DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

const esquemaMesa = z.object({
  nome: z.string().trim().min(1).max(80),
  lugares: z.coerce.number().int().min(1).max(50),
  quantidade: z.coerce.number().int().min(1).max(300),
});

async function adicionar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/mesas");
  const d = esquemaMesa.parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { error } = await sb.from("mesas").insert({ empresa_id: s.empresaId, ...d });
  if (error) throw error;
  revalidatePath("/painel/mesas");
  revalidatePath("/painel", "layout");
}

async function salvar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/mesas");
  const id = z.uuid().parse(form.get("id"));
  const d = esquemaMesa.parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { error } = await sb
    .from("mesas")
    .update({ ...d, ativo: form.get("ativo") === "on" })
    .eq("empresa_id", s.empresaId)
    .eq("id", id);
  if (error) throw error;
  revalidatePath("/painel/mesas");
  redirect("/painel/mesas?aviso=salvo");
}

/** Troca todos os horários de reserva da semana pelos do formulário. */
async function salvarHorarios(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/mesas");
  const { porDia, diasComErro } = turnosDoFormulario(form);
  if (diasComErro.length) redirect(`/painel/mesas?aviso=horario_invalido&dias=${diasComErro.join(",")}`);
  const linhas = [...porDia].flatMap(([dia, faixas]) =>
    faixas.map((f) => ({ empresa_id: s.empresaId, dia_semana: dia, inicio: f.inicio, fim: f.fim })),
  );
  const sb = await supabaseUsuario();
  const { error: e1 } = await sb.from("mesa_horarios").delete().eq("empresa_id", s.empresaId);
  if (e1) throw e1;
  if (linhas.length) {
    const { error: e2 } = await sb.from("mesa_horarios").insert(linhas);
    if (e2) throw e2;
  }
  revalidatePath("/painel/mesas");
  redirect("/painel/mesas?aviso=horarios");
}

async function salvarRegras(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/mesas");
  const d = z
    .object({
      mesa_duracao_min: z.coerce.number().int().min(30).max(360),
      mesa_intervalo_min: z.coerce.number().pipe(z.union([z.literal(15), z.literal(30), z.literal(60)])),
      mesa_tolerancia_min: z.coerce.number().int().min(0).max(120),
      mesa_grupo_max: z.coerce.number().int().min(1).max(100),
    })
    .parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { error } = await sb.from("config_ia").update(d).eq("empresa_id", s.empresaId);
  if (error) throw error;
  revalidatePath("/painel/mesas");
  redirect("/painel/mesas?aviso=regras");
}

const AVISOS: Record<string, string> = {
  salvo: "Mesa salva.",
  horarios: "Horários de reserva salvos.",
  regras: "Regras das reservas salvas.",
  fechamento: "Dias fechados. A IA não aceita reserva de mesa nesses dias.",
  fechamento_removido: "Fechamento removido. Os dias voltaram a aceitar reserva.",
};

export default async function Mesas({ searchParams }: { searchParams: Promise<{ aviso?: string; dias?: string }> }) {
  const s = await exigirTela("/painel/mesas");
  const sb = await supabaseUsuario();
  const { aviso, dias } = await searchParams;
  const [{ data: mesas }, { data: horarios }, { data: cfg }] = await Promise.all([
    sb.from("mesas").select("*").eq("empresa_id", s.empresaId).order("lugares"),
    sb.from("mesa_horarios").select("dia_semana, inicio, fim").eq("empresa_id", s.empresaId).order("inicio"),
    sb.from("config_ia").select("*").eq("empresa_id", s.empresaId).single(),
  ]);
  const regras = regrasDeMesa(cfg ?? {});
  const ativas = (mesas ?? []).filter((m) => m.ativo);
  const lugares = ativas.reduce((n, m) => n + m.lugares * m.quantidade, 0);
  const mesasTotal = ativas.reduce((n, m) => n + m.quantidade, 0);
  const semHorario = (horarios ?? []).length === 0;
  const hhmm = (t: string) => t.slice(0, 5);
  const opcoes = opcoesDeHora((horarios ?? []).flatMap((h) => [hhmm(h.inicio), hhmm(h.fim)]));
  const diasComErro = (dias ?? "")
    .split(",")
    .map(Number)
    .filter((d) => d >= 1 && d <= 7);

  return (
    <>
      <div className="cabecalho">
        <h1>Mesas</h1>
        <p className="sutil">
          Cadastre as mesas por <strong>tamanho</strong> e quantas tem de cada. A IA coloca o grupo na menor mesa livre que cabe: casal vai
          para mesa de 2; se as de 2 lotarem, vai para a de 4. Quando todas lotam no horário, ela oferece outro horário.
        </p>
      </div>
      {aviso && AVISOS[aviso] && <div className="aviso ok">{AVISOS[aviso]}</div>}
      {aviso === "fechamento_datas" && <div className="aviso erro">O último dia precisa ser igual ou depois do primeiro.</div>}
      {aviso === "horario_invalido" && (
        <div className="aviso erro">
          Horários não salvos: confira {diasComErro.map((d) => DIAS[d]).join(", ") || "os dias"}. Cada turno precisa de início e fim, o fim
          depois do início, e os dois turnos do dia não podem se cruzar.
        </div>
      )}
      {semHorario && ativas.length > 0 && (
        <div className="aviso">Falta preencher os horários de reserva abaixo: sem eles a IA não tem horário para oferecer.</div>
      )}

      <section className="cartao">
        <h2>
          Mesas {mesasTotal > 0 && <span className="sutil">· {mesasTotal} mesas, {lugares} lugares</span>}
        </h2>
        {(mesas ?? []).length === 0 && <p className="sutil">Nenhuma mesa ainda. Adicione abaixo.</p>}
        <div className="lista-quartos">
          {(mesas ?? []).map((m) => (
            <form action={salvar} key={m.id} className={`quarto-linha${m.ativo ? "" : " inativo"}`}>
              <input type="hidden" name="id" value={m.id} />
              <div className="linha">
                <div>
                  <label>Nome</label>
                  <input name="nome" defaultValue={m.nome} required maxLength={80} />
                </div>
                <div className="estreito">
                  <label>Lugares</label>
                  <input name="lugares" type="number" min={1} max={50} defaultValue={m.lugares} required />
                </div>
                <div className="estreito">
                  <label>Quantidade</label>
                  <input name="quantidade" type="number" min={1} max={300} defaultValue={m.quantidade} required />
                </div>
              </div>
              <div className="linha-form" style={{ marginTop: 10 }}>
                <label style={{ fontWeight: 400, margin: 0 }}>
                  <input type="checkbox" name="ativo" defaultChecked={m.ativo} style={{ width: "auto", minHeight: 0, marginRight: 6, flex: "none" }} />
                  Ativa (a IA usa)
                </label>
                <BotaoEnviar className="secundario" pendente="Salvando...">
                  Salvar
                </BotaoEnviar>
              </div>
            </form>
          ))}
        </div>
      </section>

      <section className="cartao">
        <h2>Adicionar mesas</h2>
        <form action={adicionar}>
          <div className="linha">
            <div>
              <label htmlFor="nome">Nome</label>
              <input id="nome" name="nome" required maxLength={80} placeholder="Mesa para 4" />
            </div>
            <div className="estreito">
              <label htmlFor="lugares">Lugares</label>
              <input id="lugares" name="lugares" type="number" min={1} max={50} defaultValue={4} required />
            </div>
            <div className="estreito">
              <label htmlFor="quantidade">Quantidade</label>
              <input id="quantidade" name="quantidade" type="number" min={1} max={300} defaultValue={1} required />
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <BotaoEnviar pendente="Adicionando...">Adicionar</BotaoEnviar>
          </div>
        </form>
      </section>

      <section className="cartao">
        <h2>Horários em que aceita reserva</h2>
        <p className="sutil">
          Escolha o <strong>primeiro e o último horário</strong> em que alguém pode chegar com reserva. Use o 2º turno se o restaurante
          abre duas vezes no dia (almoço e jantar). Dia sem horário = não aceita reserva. Para fechar um feriado ou outra data, use “Dias em que o
          restaurante fecha”, mais abaixo.
        </p>
        <form action={salvarHorarios}>
          <div className="turnos-semana">
            <span />
            <span className="sutil">1º turno</span>
            <span className="sutil">2º turno (opcional)</span>
            {[1, 2, 3, 4, 5, 6, 7].map((dia) => {
              const faixas = (horarios ?? []).filter((h) => h.dia_semana === dia);
              return (
                <div key={dia} className={`turnos-dia${diasComErro.includes(dia) ? " com-erro" : ""}`}>
                  <strong>{DIAS[dia]}</strong>
                  {Array.from({ length: TURNOS }, (_, t) => (
                    <div key={t} className="turno">
                      {(["de", "ate"] as const).map((campo) => [
                        campo === "ate" && (
                          <span key="ate" className="sutil">
                            até
                          </span>
                        ),
                        <select
                          key={campo}
                          name={`dia_${dia}_${t}_${campo}`}
                          aria-label={`${DIAS[dia]}, ${t + 1}º turno, ${campo === "de" ? "das" : "até"}`}
                          defaultValue={faixas[t] ? hhmm(campo === "de" ? faixas[t].inicio : faixas[t].fim) : ""}
                        >
                          <option value="">{campo === "de" ? (t === 0 ? "fechado" : "—") : "—"}</option>
                          {opcoes.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>,
                      ])}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div style={{ marginTop: 12 }}>
            <BotaoEnviar pendente="Salvando...">Salvar horários</BotaoEnviar>
          </div>
        </form>
      </section>

      <section className="cartao">
        <h2>Regras das reservas</h2>
        <form action={salvarRegras}>
          <div className="linha">
            <div className="estreito">
              <label htmlFor="mesa_duracao_min">Tempo de mesa (minutos)</label>
              <input id="mesa_duracao_min" name="mesa_duracao_min" type="number" min={30} max={360} step={15} defaultValue={regras.duracaoMin} required />
            </div>
            <div className="estreito">
              <label htmlFor="mesa_intervalo_min">Horários de quanto em quanto</label>
              <select id="mesa_intervalo_min" name="mesa_intervalo_min" defaultValue={String(regras.intervaloMin)}>
                <option value="15">15 minutos</option>
                <option value="30">30 minutos</option>
                <option value="60">1 hora</option>
              </select>
            </div>
            <div className="estreito">
              <label htmlFor="mesa_tolerancia_min">Tolerância de atraso (min)</label>
              <input id="mesa_tolerancia_min" name="mesa_tolerancia_min" type="number" min={0} max={120} defaultValue={regras.toleranciaMin} required />
            </div>
            <div className="estreito">
              <label htmlFor="mesa_grupo_max">Grupo máximo pela IA</label>
              <input id="mesa_grupo_max" name="mesa_grupo_max" type="number" min={1} max={100} defaultValue={regras.grupoMax} required />
            </div>
          </div>
          <p className="sutil" style={{ marginTop: 8 }}>
            <strong>Tempo de mesa</strong>: quanto tempo a reserva segura a mesa (depois disso ela pode ser reservada de novo).{" "}
            <strong>Grupo máximo</strong>: acima disso a IA não reserva e chama a equipe para combinar (juntar mesas, espaço reservado). A
            antecedência mínima e até quantos dias à frente valem as do <Link href="/painel/ia">Comportamento da IA</Link>.
          </p>
          <div style={{ marginTop: 12 }}>
            <BotaoEnviar pendente="Salvando...">Salvar regras</BotaoEnviar>
          </div>
        </form>
      </section>

      <Fechamentos area="mesas" />
    </>
  );
}
