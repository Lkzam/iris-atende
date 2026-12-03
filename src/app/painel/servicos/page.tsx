import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { formatarPreco } from "@/lib/atendimento/formatos";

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
  const s = await exigirEmpresa();
  const d = esquema.parse(Object.fromEntries(form));
  const preco_centavos = d.tipo_preco === "sob_orcamento" ? null : centavos(d.preco);
  if (d.tipo_preco !== "sob_orcamento" && preco_centavos === null) throw new Error("Informe o preço.");
  const sb = await supabaseUsuario();
  const { data: servico, error } = await sb
    .from("servicos")
    .insert({ empresa_id: s.empresaId, nome: d.nome, descricao: d.descricao || null, duracao_min: d.duracao_min, tipo_preco: d.tipo_preco, preco_centavos })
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

async function alternarAtivo(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  await sb
    .from("servicos")
    .update({ ativo: form.get("ativo") === "true" })
    .eq("empresa_id", s.empresaId)
    .eq("id", String(form.get("id")));
  revalidatePath("/painel/servicos");
}

export default async function Servicos() {
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  const { data: servicos } = await sb.from("servicos").select("*").eq("empresa_id", s.empresaId).order("nome");

  return (
    <>
      <div className="cabecalho">
        <h1>Serviços e preços</h1>
        <p className="sutil">A IA só informa o que está aqui. Serviço desativado some do atendimento.</p>
      </div>
      <section className="cartao">
        <table>
          <thead>
            <tr>
              <th>Serviço</th>
              <th>Duração</th>
              <th>Preço</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(servicos ?? []).map((sv) => (
              <tr key={sv.id}>
                <td>
                  {sv.nome} {!sv.ativo && <span className="selo">desativado</span>}
                  {sv.descricao && <div className="sutil">{sv.descricao}</div>}
                </td>
                <td>{sv.duracao_min} min</td>
                <td>{formatarPreco(sv.tipo_preco, sv.preco_centavos)}</td>
                <td>
                  <form action={alternarAtivo}>
                    <input type="hidden" name="id" value={sv.id} />
                    <input type="hidden" name="ativo" value={String(!sv.ativo)} />
                    <button className="secundario" type="submit">
                      {sv.ativo ? "Desativar" : "Ativar"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
          <div style={{ marginTop: 14 }}>
            <button type="submit">Adicionar</button>
          </div>
        </form>
      </section>
    </>
  );
}
