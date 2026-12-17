import { notFound } from "next/navigation";
import { agoraMs } from "@/lib/tempo";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { enviarPeloCanal, type Canal } from "@/lib/atendimento/envio";
import { formatarDataHora } from "@/lib/agenda/disponibilidade";
import { Atualizar } from "../../Atualizar";

/** Confere que a conversa é da empresa de quem está logado (pela RLS) antes de usar o cliente admin. */
async function conversaDaEmpresa(id: string) {
  await exigirTela("/painel/conversas");
  const sb = await supabaseUsuario();
  const { data } = await sb
    .from("conversas")
    .select("id, empresa_id, modo, pausada_ate, ia_falhas, ia_proxima_tentativa, clientes(nome, telefone), canais(id, empresa_id, tipo, instancia, status, numero)")
    .eq("id", id)
    .maybeSingle();
  return data;
}

async function responder(form: FormData) {
  "use server";
  const id = String(form.get("id"));
  const texto = String(form.get("texto") ?? "").trim().slice(0, 4000);
  const c = await conversaDaEmpresa(id);
  if (!c || !texto) return;
  const canal = c.canais as unknown as Canal;
  const cliente = c.clientes as unknown as { telefone: string };
  const sb = supabaseAdmin();
  // Grava antes de enviar: quando o eco voltar pelo webhook, é reconhecido e não pausa nada à toa.
  const { data: msg, error } = await sb
    .from("mensagens")
    .insert({ empresa_id: c.empresa_id, conversa_id: id, canal_id: canal.id, direcao: "saida", autor: "humano", texto, status: "pendente" })
    .select("id")
    .single();
  if (error) throw error;
  try {
    const { waMessageId } = await enviarPeloCanal(canal, cliente.telefone, texto);
    await sb.from("mensagens").update({ status: "enviada", wa_message_id: waMessageId }).eq("id", msg.id);
  } catch (e) {
    await sb.from("mensagens").update({ status: "erro", erro: e instanceof Error ? e.message : String(e) }).eq("id", msg.id);
  }
  await sb.from("conversas").update({ modo: "humano", ultima_mensagem_em: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/painel/conversas/${id}`);
}

async function mudarModo(form: FormData) {
  "use server";
  const id = String(form.get("id"));
  const modo = form.get("modo") === "ia" ? "ia" : "humano";
  if (!(await conversaDaEmpresa(id))) return;
  const sb = await supabaseUsuario(); // membro pode atualizar conversas (RLS)
  await sb.from("conversas").update({ modo, ...(modo === "ia" ? { pausada_ate: null } : {}) }).eq("id", id);
  revalidatePath(`/painel/conversas/${id}`);
}

export default async function Conversa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await exigirTela("/painel/conversas");
  const c = await conversaDaEmpresa(id);
  if (!c) notFound();
  const sb = await supabaseUsuario();
  const [{ data: mensagens }, { data: empresa }] = await Promise.all([
    sb.from("mensagens").select("id, autor, texto, status, erro, criado_em").eq("conversa_id", id).order("criado_em").limit(300),
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
  ]);
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const cliente = c.clientes as unknown as { nome: string | null; telefone: string };
  const pausada = c.pausada_ate && new Date(c.pausada_ate).getTime() > agoraMs();
  const comAtendente = c.modo === "humano" || pausada;

  return (
    <>
      <div className="cabecalho">
        <p>
          <Link href="/painel/conversas">← Conversas</Link>
        </p>
        <h1>{cliente.nome ?? `+${cliente.telefone}`}</h1>
        <p className="sutil">+{cliente.telefone}</p>
      </div>
      <Atualizar segundos={10} />
      {c.ia_falhas > 0 && (
        <div className="aviso erro" role="status">
          A IA está fora do ar nesta conversa ({c.ia_falhas} tentativa{c.ia_falhas > 1 ? "s" : ""}). As mensagens do cliente estão guardadas e
          serão respondidas sozinhas
          {c.ia_proxima_tentativa ? ` (próxima tentativa às ${formatarDataHora(new Date(c.ia_proxima_tentativa), fuso)})` : ""}. Se for
          urgente, responda você mesmo aqui embaixo.
        </div>
      )}
      <section className="cartao">
        <form action={mudarModo} className="linha" style={{ alignItems: "center", marginBottom: 12 }}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="modo" value={comAtendente ? "ia" : "humano"} />
          <div>
            {comAtendente ? (
              <span>
                <span className="selo alerta">com atendente</span> A IA não responde esta conversa
                {pausada && c.modo !== "humano" ? ` até ${formatarDataHora(new Date(c.pausada_ate!), fuso)}` : ""}.
              </span>
            ) : (
              <span>
                <span className="selo ok">IA</span> A IA está atendendo esta conversa.
              </span>
            )}
          </div>
          <div className="estreito">
            <button type="submit" className="secundario">
              {comAtendente ? "Devolver para a IA" : "Assumir conversa"}
            </button>
          </div>
        </form>
        <div className="conversa">
          {(mensagens ?? []).map((m) => (
            <div key={m.id} className={`balao ${m.autor === "sistema" || m.autor === "lembrete" ? "ia" : m.autor}`}>
              {m.texto}
              <span className="meta">
                {m.autor === "ia" ? "IA · " : m.autor === "humano" ? "Atendente · " : m.autor === "lembrete" ? "Lembrete automático · " : ""}
                {formatarDataHora(new Date(m.criado_em), fuso)}
                {m.status === "erro" ? ` · não enviada${m.erro ? `: ${m.erro}` : ""}` : ""}
                {m.status === "ignorada" ? " · IA não respondeu" : ""}
                {m.status === "pendente" && m.autor === "cliente" ? " · aguardando resposta" : ""}
                {m.status === "pendente" && m.autor === "ia" && m.erro ? " · ainda não chegou ao cliente: tentando enviar de novo" : ""}
              </span>
            </div>
          ))}
        </div>
        <form action={responder} className="linha" style={{ marginTop: 12 }}>
          <input type="hidden" name="id" value={id} />
          <div>
            <input name="texto" placeholder="Responder como atendente (a IA para nesta conversa)" autoComplete="off" required />
          </div>
          <div className="estreito">
            <button type="submit">Enviar</button>
          </div>
        </form>
      </section>
    </>
  );
}
