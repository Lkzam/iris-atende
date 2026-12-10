import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ehPasso, lerCampos, PASSOS, type Campo, type IdPasso, type Passo } from "./passos";

export const metadata = { title: "Mapa do atendimento · Iris Atende" };

async function salvarPasso(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
  const id = form.get("passo");
  if (!ehPasso(id)) throw new Error("Passo inválido.");
  const passo: Passo = PASSOS[id];
  if (passo.campos.length === 0) return;
  const dados = lerCampos(passo, form);
  const sb = await supabaseUsuario();
  const { error } = await sb.from("config_ia").update(dados).eq("empresa_id", s.empresaId);
  if (error) throw error;
  revalidatePath("/painel/fluxo");
  revalidatePath("/painel/ia");
  revalidatePath("/painel");
  redirect(`/painel/fluxo?passo=${id}&salvo=1`);
}

type Estado = "ligado" | "desligado" | "fixo" | "alerta";
interface Bloco {
  id: IdPasso;
  icone: string;
  resumo: string;
  estado: Estado;
}

const linhas = (t: string | null | undefined) => (t ?? "").split("\n").filter((l) => l.trim()).length;

export default async function MapaDoAtendimento({ searchParams }: { searchParams: Promise<{ passo?: string; salvo?: string }> }) {
  const s = await exigirEmpresa();
  const { passo: pedido, salvo } = await searchParams;
  const sb = await supabaseUsuario();
  const [config, empresa, servicos, canais, google] = await Promise.all([
    sb.from("config_ia").select("*").eq("empresa_id", s.empresaId).single(),
    sb.from("empresas").select("telefone_aviso").eq("id", s.empresaId).single(),
    sb.from("servicos").select("id", { count: "exact", head: true }).eq("empresa_id", s.empresaId).eq("ativo", true),
    sb.from("canais").select("status").eq("empresa_id", s.empresaId).eq("tipo", "evolution"),
    supabaseAdmin().from("integracoes_google").select("email").eq("empresa_id", s.empresaId).maybeSingle(),
  ]);
  const c = config.data;
  if (!c) return null;

  const whatsapp = (canais.data ?? []).some((x) => x.status === "conectado");
  const nServicos = servicos.count ?? 0;
  const mudaPelaIa = c.ia_pode_remarcar || c.ia_pode_cancelar;

  const b = (id: IdPasso, icone: string, resumo: string, estado: Estado): Bloco => ({ id, icone, resumo, estado });
  const topo = [
    b(
      "entrada",
      "💬",
      `${c.ia_ativa ? "IA ligada" : "IA desligada"} · ${whatsapp ? "WhatsApp conectado" : "WhatsApp não conectado"}`,
      c.ia_ativa && whatsapp ? "ligado" : "alerta",
    ),
    b("boas_vindas", "👋", `${c.nome_assistente} se apresenta${c.boas_vindas ? " com a sua mensagem" : ""}`, "ligado"),
  ];
  const ramos: { titulo: string; blocos: Bloco[] }[] = [
    {
      titulo: "Quer agendar",
      blocos: [
        b("servicos", "✂️", nServicos ? `${nServicos} serviço${nServicos > 1 ? "s" : ""} ativo${nServicos > 1 ? "s" : ""}` : "Nenhum serviço cadastrado", nServicos ? "ligado" : "alerta"),
        b("horarios", "🕒", `De ${c.intervalo_slots_min} em ${c.intervalo_slots_min} min · mín. ${c.antecedencia_min_horas}h antes · até ${c.janela_dias} dias`, "ligado"),
        b("nome", "🙋", c.pedir_nome ? "Pergunta o nome" : "Não pede o nome", c.pedir_nome ? "ligado" : "desligado"),
        b(
          "pagamento",
          "💳",
          !c.pagamento_perguntar ? "Não pergunta" : c.pagamento_pix_chave ? "Pix na conversa ou presencial" : "Avisa que é presencial",
          c.pagamento_perguntar ? "ligado" : "desligado",
        ),
        b("confirmar", "✅", "Só agenda depois do sim do cliente", "fixo"),
        b("agendado", "📅", google.data ? "Na Agenda e no Google Agenda" : "Entra na Agenda do painel", "fixo"),
      ],
    },
    {
      titulo: "Já tem horário",
      blocos: [
        b("lembrete", "⏰", c.lembrete_ativo ? `${c.lembrete_horas}h antes, pede para confirmar` : "Desligado", c.lembrete_ativo ? "ligado" : "desligado"),
        b("ja_tem", "🔎", "Só os horários do próprio número", "fixo"),
        b("remarcar", "🔁", c.ia_pode_remarcar ? "A IA remarca" : "Vai para a equipe", c.ia_pode_remarcar ? "ligado" : "desligado"),
        b("cancelar", "❌", c.ia_pode_cancelar ? "A IA cancela" : "Vai para a equipe", c.ia_pode_cancelar ? "ligado" : "desligado"),
        b(
          "prazo",
          "⏳",
          !mudaPelaIa ? "Sem efeito: a equipe faz tudo" : c.antecedencia_alteracao_horas ? `Até ${c.antecedencia_alteracao_horas}h antes` : "A qualquer momento",
          mudaPelaIa ? "ligado" : "desligado",
        ),
      ],
    },
    {
      titulo: "Outros assuntos",
      blocos: [
        b("duvidas", "❓", linhas(c.faq) ? `${linhas(c.faq)} informaç${linhas(c.faq) > 1 ? "ões" : "ão"} cadastrada${linhas(c.faq) > 1 ? "s" : ""}` : "Nenhuma informação cadastrada", linhas(c.faq) ? "ligado" : "alerta"),
        b("tom", "🗣️", c.tom ? c.tom.slice(0, 60) : "Padrão: simpática e objetiva", "ligado"),
        b("regras", "📌", linhas(c.regras) ? `${linhas(c.regras)} regra${linhas(c.regras) > 1 ? "s" : ""}` : "Nenhuma regra extra", "ligado"),
        b("equipe", "🧑‍💼", "Pessoa, reclamação, cobrança ou dúvida", "fixo"),
      ],
    },
  ];
  const fim = b(
    "aviso",
    "🔔",
    empresa.data?.telefone_aviso ? `No WhatsApp +${empresa.data.telefone_aviso}` : "Falta informar o número",
    empresa.data?.telefone_aviso ? "fixo" : "alerta",
  );

  const selecionado = ehPasso(pedido) ? pedido : null;
  const no = (x: Bloco) => (
    <Link
      key={x.id}
      href={selecionado === x.id ? "/painel/fluxo" : `/painel/fluxo?passo=${x.id}`}
      scroll={false}
      className={`no ${x.estado}${selecionado === x.id ? " ativo" : ""}`}
      aria-current={selecionado === x.id ? "true" : undefined}
    >
      <span className="no-titulo">
        <span aria-hidden>{x.icone}</span> {PASSOS[x.id].titulo}
        {x.estado === "fixo" && <span className="cadeado" title="Regra fixa">🔒</span>}
      </span>
      <span className="no-resumo">{x.resumo}</span>
    </Link>
  );
  const seta = (chave: string) => <div key={chave} className="seta" aria-hidden />;

  return (
    <>
      <div className="cabecalho">
        <h1>Mapa do atendimento</h1>
        <p className="sutil">
          O caminho que o cliente faz no WhatsApp. Clique num bloco para ver o que acontece nele e mudar o que for editável.
        </p>
      </div>

      <div className="mapa">
        <div className="arvore">
          {topo.flatMap((x, i) => [no(x), seta(`s${i}`)])}
          <div className="ramos">
            {ramos.map((r) => (
              <div key={r.titulo} className="ramo">
                <span className="rotulo-ramo">{r.titulo}</span>
                {r.blocos.flatMap((x) => [seta(`${x.id}-a`), no(x)])}
                <div className="seta final" aria-hidden />
              </div>
            ))}
          </div>
          <div className="juncao" aria-hidden />
          {no(fim)}
          <p className="sutil legenda">
            <span className="mini ligado" /> editável · <span className="mini desligado" /> desligado ·{" "}
            <span className="mini alerta" /> precisa de atenção · 🔒 regra fixa de segurança
          </p>
        </div>

        <aside className="painel-passo">
          {selecionado ? (
            <DetalhePasso id={selecionado} config={c} salvo={salvo === "1"} />
          ) : (
            <div className="cartao">
              <h2>Como usar</h2>
              <p className="sutil">
                Cada bloco é um passo da conversa. Os blocos com borda colorida você pode mudar; os com 🔒 são regras de segurança que
                valem para todas as empresas.
              </p>
              <p className="sutil">
                Mudou algo? Teste em <Link href="/painel/simulador">Testar a IA</Link> antes de deixar valendo para os clientes.
              </p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function DetalhePasso({ id, config, salvo }: { id: IdPasso; config: Record<string, unknown>; salvo: boolean }) {
  const p: Passo = PASSOS[id];
  return (
    <div className="cartao">
      <div className="linha" style={{ alignItems: "center", marginBottom: 6 }}>
        <h2 style={{ margin: 0 }}>{p.titulo}</h2>
        <Link href="/painel/fluxo" scroll={false} className="estreito sutil">
          fechar
        </Link>
      </div>
      <p className="sutil">{p.descricao}</p>
      {salvo && <div className="aviso ok">Salvo. Já vale para as próximas mensagens.</div>}

      {p.campos.length > 0 && (
        <form action={salvarPasso} key={id}>
          <input type="hidden" name="passo" value={id} />
          {p.campos.map((campo) => (
            <CampoForm key={campo.nome} campo={campo} valor={config[campo.nome]} />
          ))}
          <div style={{ marginTop: 12 }}>
            <button type="submit">Salvar</button>
          </div>
        </form>
      )}

      {p.fixas && (
        <>
          <h3 className="subtitulo">Regras fixas</h3>
          <ul className="fixas">
            {p.fixas.map((f) => (
              <li key={f}>🔒 {f}</li>
            ))}
          </ul>
        </>
      )}
      {p.links && (
        <p style={{ marginTop: 10 }}>
          {p.links.map((l, i) => (
            <span key={l.href + l.texto}>
              {i > 0 && " · "}
              <Link href={l.href}>{l.texto}</Link>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function CampoForm({ campo, valor }: { campo: Campo; valor: unknown }) {
  const id = `campo-${campo.nome}`;
  switch (campo.tipo) {
    case "liga":
      return (
        <>
          <label htmlFor={id} style={{ fontWeight: 400 }}>
            <input id={id} type="checkbox" name={campo.nome} defaultChecked={Boolean(valor)} /> {campo.rotulo}
          </label>
          {campo.ajuda && <p className="sutil">{campo.ajuda}</p>}
        </>
      );
    case "numero":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <input id={id} name={campo.nome} type="number" min={campo.min} max={campo.max} defaultValue={Number(valor ?? 0)} required />
          {campo.ajuda && <p className="sutil">{campo.ajuda}</p>}
        </>
      );
    case "opcoes":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <select id={id} name={campo.nome} defaultValue={String(valor)}>
            {campo.opcoes.map((n) => (
              <option key={n} value={n}>
                {n} {campo.sufixo}
              </option>
            ))}
          </select>
        </>
      );
    case "curto":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <input
            id={id}
            name={campo.nome}
            maxLength={campo.max}
            defaultValue={String(valor ?? "")}
            placeholder={campo.placeholder}
            required={!campo.opcional}
          />
          {campo.ajuda && <p className="sutil">{campo.ajuda}</p>}
        </>
      );
    case "texto":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <textarea
            id={id}
            name={campo.nome}
            maxLength={campo.max}
            defaultValue={String(valor ?? "")}
            placeholder={campo.placeholder}
            style={campo.alto ? { minHeight: 200 } : undefined}
          />
        </>
      );
  }
}
