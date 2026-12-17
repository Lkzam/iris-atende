import { revalidatePath } from "next/cache";
import { iaLiberadaParaEmpresa, tetoDaEmpresa } from "@/lib/assinatura/servidor";
import { exigirTela } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { segredoAleatorio, sha256 } from "@/lib/cripto";
import { redirect } from "next/navigation";
import { LIMITE_SIMULADOR_POR_HORA, processarConversa, simuladorNoLimite } from "@/lib/atendimento/worker";
import type { Canal } from "@/lib/atendimento/envio";
import { obterConversa } from "@/lib/atendimento/entrada";

export const maxDuration = 60;

const TELEFONE_TESTE = "5500000000000";

/** Canal "simulador" da empresa: a IA responde de verdade, mas nada é gravado na agenda nem enviado no WhatsApp. */
async function canalSimulador(empresaId: string): Promise<Canal> {
  const sb = supabaseAdmin();
  const instancia = `sim-${empresaId}`;
  const busca = () =>
    sb.from("canais").select("id, empresa_id, tipo, instancia, status, numero").eq("instancia", instancia).maybeSingle();
  let { data } = await busca();
  if (!data) {
    await sb.from("canais").insert({
      empresa_id: empresaId,
      tipo: "simulador",
      instancia,
      webhook_token_hash: sha256(segredoAleatorio()), // simulador não recebe webhook
      status: "conectado",
    });
    ({ data } = await busca());
  }
  return data as Canal;
}

async function conversaDeTeste(empresaId: string) {
  const sb = supabaseAdmin();
  const canal = await canalSimulador(empresaId);
  let { data: cliente } = await sb
    .from("clientes")
    .select("id")
    .eq("empresa_id", empresaId)
    .eq("telefone", TELEFONE_TESTE)
    .maybeSingle();
  if (!cliente) {
    await sb.from("clientes").insert({ empresa_id: empresaId, telefone: TELEFONE_TESTE, nome: "Cliente de teste" });
    ({ data: cliente } = await sb.from("clientes").select("id").eq("empresa_id", empresaId).eq("telefone", TELEFONE_TESTE).single());
  }
  const conversaId = await obterConversa(sb, canal, cliente!.id);
  return { canal, conversaId };
}

async function enviar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/simulador");
  const texto = String(form.get("texto") ?? "").trim().slice(0, 2000);
  if (!texto) return;
  if (await simuladorNoLimite(s.empresaId)) redirect("/painel/simulador?limite=1");
  if (!(await iaLiberadaParaEmpresa(s.empresaId))) redirect("/painel/assinatura");
  if ((await tetoDaEmpresa(s.empresaId))?.estourado) redirect("/painel/simulador?teto=1");
  const sb = supabaseAdmin();
  const { canal, conversaId } = await conversaDeTeste(s.empresaId);
  await sb.from("mensagens").insert({
    empresa_id: s.empresaId,
    conversa_id: conversaId,
    canal_id: canal.id,
    direcao: "entrada",
    autor: "cliente",
    texto,
    status: "pendente",
  });
  await processarConversa(conversaId, { esperarSilencioMs: 0 });
  revalidatePath("/painel/simulador");
}

async function recomecar() {
  "use server";
  const s = await exigirTela("/painel/simulador");
  await supabaseAdmin().from("canais").delete().eq("instancia", `sim-${s.empresaId}`).eq("empresa_id", s.empresaId);
  revalidatePath("/painel/simulador");
}

export default async function Simulador({ searchParams }: { searchParams: Promise<{ limite?: string; teto?: string }> }) {
  const s = await exigirTela("/painel/simulador");
  const { limite, teto } = await searchParams;
  const sb = supabaseAdmin();
  const { data: canal } = await sb.from("canais").select("id").eq("instancia", `sim-${s.empresaId}`).eq("empresa_id", s.empresaId).maybeSingle();
  const { data: mensagens } = canal
    ? await sb.from("mensagens").select("id, direcao, autor, texto, status, criado_em").eq("canal_id", canal.id).order("criado_em").limit(200)
    : { data: [] };
  // Última classificação estruturada (o mesmo JSON que vai para o banco nas conversas reais).
  const { data: ultima } = canal
    ? await sb
        .from("classificacoes")
        .select("categoria, prioridade, assunto, precisa_humano, modelo, versao_prompt, conversas!inner(canal_id)")
        .eq("empresa_id", s.empresaId)
        .eq("conversas.canal_id", canal.id)
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };

  return (
    <>
      <div className="cabecalho">
        <h1>Testar a IA</h1>
        <p className="sutil">
          Converse como se fosse um cliente. A IA usa seus serviços, preços e horários reais, mas no teste nada é marcado na agenda nem
          enviado no WhatsApp. Funciona mesmo com a IA desligada.
        </p>
      </div>
      {limite && (
        <div className="aviso">
          O teste chegou ao limite de {LIMITE_SIMULADOR_POR_HORA} respostas por hora. Tente de novo daqui a pouco.
        </div>
      )}
      {teto && (
        <div className="aviso erro">
          A IA atingiu o limite de uso do mês (o teste também conta). Ela volta no dia 1, ou fale com o suporte para aumentar.
        </div>
      )}
      <section className="cartao">
        <div className="conversa">
          {(mensagens ?? []).length === 0 && <p className="sutil">Mande um &quot;oi&quot; para começar.</p>}
          {(mensagens ?? []).map((m) => (
            <div key={m.id} className={`balao ${m.autor}`}>
              {m.texto}
              {m.status === "erro" && <div className="sutil">(não respondida: erro)</div>}
              {m.status === "pendente" && m.autor === "cliente" && (
                <div className="sutil">(aguardando: se a IA estiver fora do ar, o sistema tenta de novo sozinho)</div>
              )}
            </div>
          ))}
        </div>
        <form action={enviar} className="linha" style={{ marginTop: 12 }}>
          <div>
            <input name="texto" placeholder="Escreva como cliente..." autoComplete="off" required autoFocus />
          </div>
          <div className="estreito">
            <button type="submit">Enviar</button>
          </div>
        </form>
        <form action={recomecar} style={{ marginTop: 8 }}>
          <button type="submit" className="secundario">
            Recomeçar conversa
          </button>
        </form>
      </section>
      {ultima && (
        <section className="cartao">
          <h2>Como a IA classificou a última mensagem</h2>
          <p className="sutil">
            Nas conversas reais isto é gravado no banco e, se for prioridade alta ou precisar de uma pessoa, vira alerta no painel.
          </p>
          <pre className="json">
            {JSON.stringify(
              {
                categoria: ultima.categoria,
                prioridade: ultima.prioridade,
                assunto: ultima.assunto,
                precisa_humano: ultima.precisa_humano,
                modelo: ultima.modelo,
                versao_prompt: ultima.versao_prompt,
              },
              null,
              2,
            )}
          </pre>
        </section>
      )}
    </>
  );
}
