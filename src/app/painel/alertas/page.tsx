import Link from "next/link";
import { revalidatePath } from "next/cache";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { formatarDataHora } from "@/lib/agenda/disponibilidade";
import { Atualizar } from "../Atualizar";

const CATEGORIA: Record<string, string> = {
  agendamento: "Agendamento",
  alteracao: "Remarcar/cancelar",
  duvida: "Dúvida",
  financeiro: "Financeiro",
  reclamacao: "Reclamação",
  urgencia: "Urgência",
  outro: "Outro",
  sistema: "Sistema",
};
const PRIORIDADE: Record<string, { classe: string; texto: string }> = {
  alta: { classe: "erro", texto: "Alta" },
  media: { classe: "alerta", texto: "Média" },
  baixa: { classe: "", texto: "Baixa" },
};

async function resolver(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/alertas");
  const sb = await supabaseUsuario();
  // Cliente do usuário: a RLS garante que só resolve alerta da própria empresa; o grant só libera estas 2 colunas.
  await sb
    .from("classificacoes")
    .update({ resolvido_em: new Date().toISOString(), resolvido_por: s.usuarioId })
    .eq("id", String(form.get("id")))
    .eq("empresa_id", s.empresaId)
    .is("resolvido_em", null);
  revalidatePath("/painel", "layout");
}

type Linha = {
  id: string;
  conversa_id: string;
  categoria: string;
  prioridade: string;
  assunto: string;
  precisa_humano: boolean;
  criado_em: string;
  conversas: { clientes: { nome: string | null; telefone: string } | null } | null;
};

export default async function Alertas({ searchParams }: { searchParams: Promise<{ categoria?: string }> }) {
  const s = await exigirTela("/painel/alertas");
  const { categoria } = await searchParams;
  const filtro = categoria && categoria in CATEGORIA ? categoria : null;
  const sb = await supabaseUsuario();
  const campos = "id, conversa_id, categoria, prioridade, assunto, precisa_humano, criado_em, conversas(clientes(nome, telefone))";

  let todos = sb
    .from("classificacoes")
    .select(campos)
    .eq("empresa_id", s.empresaId)
    .eq("simulacao", false)
    .order("prioridade_peso", { ascending: false })
    .order("criado_em", { ascending: false })
    .limit(100);
  if (filtro) todos = todos.eq("categoria", filtro);

  const [{ data: abertos }, { data: assuntos }, { data: empresa }] = await Promise.all([
    sb
      .from("classificacoes")
      .select(campos)
      .eq("empresa_id", s.empresaId)
      .eq("alerta", true)
      .is("resolvido_em", null)
      .order("prioridade_peso", { ascending: false })
      .order("criado_em", { ascending: true })
      .limit(50),
    todos,
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
  ]);
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const nome = (l: Linha) => {
    const c = l.conversas?.clientes;
    return c ? (c.nome ?? `+${c.telefone}`) : "Cliente";
  };

  return (
    <>
      <div className="cabecalho">
        <h1>Alertas e assuntos</h1>
        <p className="sutil">
          A IA classifica cada mensagem (categoria, prioridade e assunto). O que precisa de uma pessoa ou é urgente aparece aqui primeiro.
        </p>
      </div>
      <Atualizar segundos={20} />

      <section className="cartao">
        <h2>Precisam de atenção ({(abertos ?? []).length})</h2>
        {(abertos ?? []).length === 0 ? (
          <p className="sutil">Nada pendente. 🎉</p>
        ) : (
          <table>
            <tbody>
              {(abertos as unknown as Linha[]).map((l) => (
                <tr key={l.id}>
                  <td>
                    <span className={`selo ${PRIORIDADE[l.prioridade]?.classe ?? ""}`}>{PRIORIDADE[l.prioridade]?.texto}</span>
                  </td>
                  <td>
                    <strong>{l.assunto}</strong>
                    <div className="sutil">
                      {CATEGORIA[l.categoria] ?? l.categoria} · {nome(l)} · {formatarDataHora(new Date(l.criado_em), fuso)}
                      {l.precisa_humano ? " · precisa de pessoa" : ""}
                    </div>
                  </td>
                  <td className="acoes-celula">
                    <div className="acoes">
                      <Link className="botao secundario" href={`/painel/conversas/${l.conversa_id}`}>
                        Abrir conversa
                      </Link>
                      <form action={resolver}>
                        <input type="hidden" name="id" value={l.id} />
                        <button type="submit">Resolvido</button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="cartao">
        <h2>Todos os assuntos</h2>
        <nav className="abas" aria-label="Categoria">
          <a href="?" aria-current={!filtro ? "page" : undefined}>
            Todas
          </a>
          {Object.entries(CATEGORIA).map(([valor, texto]) => (
            <a key={valor} href={`?categoria=${valor}`} aria-current={filtro === valor ? "page" : undefined}>
              {texto}
            </a>
          ))}
        </nav>
        {(assuntos ?? []).length === 0 ? (
          <p className="sutil">Nenhuma mensagem classificada ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Prioridade</th>
                <th>Assunto</th>
                <th>Categoria</th>
                <th>Quando</th>
              </tr>
            </thead>
            <tbody>
              {(assuntos as unknown as Linha[]).map((l) => (
                <tr key={l.id}>
                  <td>
                    <span className={`selo ${PRIORIDADE[l.prioridade]?.classe ?? ""}`}>{PRIORIDADE[l.prioridade]?.texto}</span>
                  </td>
                  <td>
                    <Link href={`/painel/conversas/${l.conversa_id}`}>{l.assunto}</Link>
                    <div className="sutil">{nome(l)}</div>
                  </td>
                  <td>{CATEGORIA[l.categoria] ?? l.categoria}</td>
                  <td className="sutil">{formatarDataHora(new Date(l.criado_em), fuso)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
