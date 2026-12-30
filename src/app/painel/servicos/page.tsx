import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { formatarPreco } from "@/lib/atendimento/formatos";
import { BotaoExcluir } from "./BotaoExcluir";
import { CampoVagas } from "./CampoVagas";
import { lerVagas, textoVagas } from "@/lib/agenda/vagas";

const esquema = z.object({
  nome: z.string().trim().min(1).max(120),
  descricao: z.string().trim().max(500).optional(),
  duracao_min: z.coerce.number().int().min(5).max(720),
  tipo_preco: z.enum(["fixo", "a_partir_de", "sob_orcamento"]),
  preco: z.string().optional(),
});

function centavos(preco?: string): number | null {
  if (!preco?.trim()) return null;
  const n = Number(preco.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

async function adicionar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/servicos");
  const d = esquema.parse(Object.fromEntries(form));
  const preco_centavos = d.tipo_preco === "sob_orcamento" ? null : centavos(d.preco);
  if (d.tipo_preco !== "sob_orcamento" && preco_centavos === null) throw new Error("Informe o preço.");
  const sb = await supabaseUsuario();
  const { data: servico, error } = await sb
    .from("servicos")
    .insert({ empresa_id: s.empresaId, nome: d.nome, descricao: d.descricao || null, duracao_min: d.duracao_min, tipo_preco: d.tipo_preco, preco_centavos, vagas_por_horario: lerVagas(form) })
    .select("id")
    .single();
  if (error) throw error;
  // Novo serviço já fica habilitado para todos os profissionais ativos (dá para tirar na tela de profissionais).
  const { data: profs } = await sb.from("profissionais").select("id").eq("empresa_id", s.empresaId).eq("ativo", true);
  if (profs?.length) {
    await sb
      .from("profissional_servicos")
      .insert(profs.map((p) => ({ empresa_id: s.empresaId, profissional_id: p.id, servico_id: servico.id })));
  }
  revalidatePath("/painel/servicos");
}

/** Muda quantos clientes cabem no mesmo horário. Vale para os próximos agendamentos; os já marcados ficam. */
async function salvarVagas(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/servicos");
  const sb = await supabaseUsuario();
  const { error } = await sb
    .from("servicos")
    .update({ vagas_por_horario: lerVagas(form) })
    .eq("empresa_id", s.empresaId)
    .eq("id", String(form.get("id")));
  if (error) throw error;
  revalidatePath("/painel/servicos");
  redirect("/painel/servicos?aviso=vagas");
}

async function alternarAtivo(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/servicos");
  const sb = await supabaseUsuario();
  await sb
    .from("servicos")
    .update({ ativo: form.get("ativo") === "true" })
    .eq("empresa_id", s.empresaId)
    .eq("id", String(form.get("id")));
  revalidatePath("/painel/servicos");
}

/**
 * Apaga o serviço. Se ele já tem agendamento (mesmo antigo), o banco não deixa apagar para não perder o histórico:
 * aí ele é só desativado e vai para "Desativados".
 */
async function excluir(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/servicos");
  const sb = await supabaseUsuario();
  const id = String(form.get("id"));
  const { error } = await sb.from("servicos").delete().eq("empresa_id", s.empresaId).eq("id", id);
  if (error?.code === "23503") {
    await sb.from("servicos").update({ ativo: false }).eq("empresa_id", s.empresaId).eq("id", id);
    revalidatePath("/painel/servicos");
    redirect("/painel/servicos?aviso=em_uso");
  }
  if (error) throw error;
  revalidatePath("/painel/servicos");
  redirect("/painel/servicos?aviso=excluido");
}

const AVISOS: Record<string, { classe: string; texto: string }> = {
  vagas: { classe: "ok", texto: "Limite por horário salvo. Vale para os próximos agendamentos." },
  excluido: { classe: "ok", texto: "Serviço excluído." },
  em_uso: {
    classe: "",
    texto: "Esse serviço já tem agendamentos no histórico, então não pode ser apagado. Ele foi desativado e guardado em Desativados.",
  },
};

export default async function Servicos({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const s = await exigirTela("/painel/servicos");
  const sb = await supabaseUsuario();
  const { aviso } = await searchParams;
  const { data: todos } = await sb.from("servicos").select("*").eq("empresa_id", s.empresaId).order("nome");
  const servicos = (todos ?? []).filter((sv) => sv.ativo);
  const desativados = (todos ?? []).filter((sv) => !sv.ativo);
  const msg = aviso ? AVISOS[aviso] : undefined;

  return (
    <>
      <div className="cabecalho">
        <h1>Serviços e preços</h1>
        <p className="sutil">A IA só informa o que está aqui. Serviço desativado some do atendimento.</p>
      </div>
      {msg && <div className={`aviso ${msg.classe}`}>{msg.texto}</div>}
      <section className="cartao">
        {servicos.length === 0 ? (
          <p className="sutil">Nenhum serviço ativo. Adicione abaixo.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Serviço</th>
                <th>Duração</th>
                <th>Preço</th>
                <th>No mesmo horário</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {servicos.map((sv) => (
                <tr key={sv.id}>
                  <td>
                    {sv.nome}
                    {sv.descricao && <div className="sutil">{sv.descricao}</div>}
                  </td>
                  <td>{sv.duracao_min} min</td>
                  <td>{formatarPreco(sv.tipo_preco, sv.preco_centavos)}</td>
                  <td data-rotulo="No mesmo horário">
                    {textoVagas(sv.vagas_por_horario)}
                    <details className="mudar-acesso">
                      <summary>Mudar</summary>
                      <form action={salvarVagas}>
                        <input type="hidden" name="id" value={sv.id} />
                        <CampoVagas id={sv.id} atual={sv.vagas_por_horario} />
                        <button className="secundario" type="submit">
                          Salvar
                        </button>
                      </form>
                    </details>
                  </td>
                  <td className="acoes-celula">
                    <div className="acoes">
                      <form action={alternarAtivo}>
                        <input type="hidden" name="id" value={sv.id} />
                        <input type="hidden" name="ativo" value="false" />
                        <button className="secundario" type="submit">
                          Desativar
                        </button>
                      </form>
                      <form action={excluir}>
                        <input type="hidden" name="id" value={sv.id} />
                        <BotaoExcluir nome={sv.nome} />
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {desativados.length > 0 && (
          <details className="desativados">
            <summary>Desativados ({desativados.length})</summary>
            <p className="sutil">A IA não oferece estes serviços. Os que já têm agendamento ficam guardados para o histórico.</p>
            <table>
              <tbody>
                {desativados.map((sv) => (
                  <tr key={sv.id}>
                    <td className="sutil">{sv.nome}</td>
                    <td className="sutil">{sv.duracao_min} min</td>
                    <td className="acoes-celula">
                      <div className="acoes">
                        <form action={alternarAtivo}>
                          <input type="hidden" name="id" value={sv.id} />
                          <input type="hidden" name="ativo" value="true" />
                          <button className="secundario" type="submit">
                            Reativar
                          </button>
                        </form>
                        <form action={excluir}>
                          <input type="hidden" name="id" value={sv.id} />
                          <BotaoExcluir nome={sv.nome} />
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </section>
      <section className="cartao">
        <h2>Adicionar serviço</h2>
        <form action={adicionar}>
          <div className="linha">
            <div>
              <label htmlFor="nome">Nome</label>
              <input id="nome" name="nome" required />
            </div>
            <div className="estreito">
              <label htmlFor="duracao_min">Duração (min)</label>
              <input id="duracao_min" name="duracao_min" type="number" min={5} max={720} step={5} defaultValue={30} required />
            </div>
            <div>
              <label htmlFor="tipo_preco">Tipo de preço</label>
              <select id="tipo_preco" name="tipo_preco" defaultValue="fixo">
                <option value="fixo">Fixo</option>
                <option value="a_partir_de">A partir de</option>
                <option value="sob_orcamento">Sob orçamento</option>
              </select>
            </div>
            <div className="estreito">
              <label htmlFor="preco">Preço (R$)</label>
              <input id="preco" name="preco" inputMode="decimal" placeholder="50,00" />
            </div>
          </div>
          <label htmlFor="descricao">Descrição (opcional)</label>
          <input id="descricao" name="descricao" />
          <CampoVagas id="novo" />
          <div style={{ marginTop: 14 }}>
            <button type="submit">Adicionar</button>
          </div>
        </form>
      </section>
    </>
  );
}
