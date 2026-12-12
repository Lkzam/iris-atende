import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { lerFaixas } from "@/lib/mesas/regras";
import { regrasDeMesa } from "@/lib/mesas/config";
import { BotaoEnviar } from "../BotaoEnviar";

const DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

const esquemaMesa = z.object({
  nome: z.string().trim().min(1).max(80),
  lugares: z.coerce.number().int().min(1).max(50),
  quantidade: z.coerce.number().int().min(1).max(300),
});

async function adicionar(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
  const d = esquemaMesa.parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { error } = await sb.from("mesas").insert({ empresa_id: s.empresaId, ...d });
  if (error) throw error;
  revalidatePath("/painel/mesas");
  revalidatePath("/painel", "layout");
}

async function salvar(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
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
  const s = await exigirEmpresa();
  const linhas = [1, 2, 3, 4, 5, 6, 7].flatMap((dia) =>
    lerFaixas(String(form.get(`dia_${dia}`) ?? "")).map((f) => ({ empresa_id: s.empresaId, dia_semana: dia, inicio: f.inicio, fim: f.fim })),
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
  const s = await exigirEmpresa();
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
};

const texto = (faixas: { inicio: string; fim: string }[]) => faixas.map((f) => `${f.inicio.slice(0, 5)}-${f.fim.slice(0, 5)}`).join(", ");

export default async function Mesas({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  const { aviso } = await searchParams;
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
          Coloque o <strong>primeiro e o último horário</strong> em que alguém pode chegar com reserva, no formato{" "}
          <code>12:00-14:30, 19:00-22:00</code>. Dia vazio = não aceita reserva. Para fechar um feriado, use “Folgas, feriados e bloqueios”
          em <Link href="/painel/profissionais">Profissionais e horários</Link> marcando “todos”.
        </p>
        <form action={salvarHorarios}>
          <div className="horarios-semana">
            {[1, 2, 3, 4, 5, 6, 7].map((dia) => (
              <div key={dia} className="linha-form">
                <label htmlFor={`dia_${dia}`} style={{ width: 90, margin: 0 }}>
                  {DIAS[dia]}
                </label>
                <input
                  id={`dia_${dia}`}
                  name={`dia_${dia}`}
                  defaultValue={texto((horarios ?? []).filter((h) => h.dia_semana === dia))}
                  placeholder="fechado"
                />
              </div>
            ))}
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
            antecedência mínima e até quantos dias à frente valem as do <Link href="/painel/fluxo">Mapa do atendimento</Link>.
          </p>
          <div style={{ marginTop: 12 }}>
            <BotaoEnviar pendente="Salvando...">Salvar regras</BotaoEnviar>
          </div>
        </form>
      </section>
    </>
  );
}
