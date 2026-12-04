import { revalidatePath } from "next/cache";
import { exigirEmpresa } from "@/lib/supabase/servidor";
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
  const s = await exigirEmpresa();
  const texto = String(form.get("texto") ?? "").trim().slice(0, 2000);
  if (!texto) return;
  if (await simuladorNoLimite(s.empresaId)) redirect("/painel/simulador?limite=1");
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
  const s = await exigirEmpresa();
  await supabaseAdmin().from("canais").delete().eq("instancia", `sim-${s.empresaId}`).eq("empresa_id", s.empresaId);
  revalidatePath("/painel/simulador");
}

export default async function Simulador({ searchParams }: { searchParams: Promise<{ limite?: string }> }) {
  const s = await exigirEmpresa();
  const { limite } = await searchParams;
  const sb = supabaseAdmin();
  const { data: canal } = await sb.from("canais").select("id").eq("instancia", `sim-${s.empresaId}`).eq("empresa_id", s.empresaId).maybeSingle();
  const { data: mensagens } = canal
    ? await sb.from("mensagens").select("id, direcao, autor, texto, status, criado_em").eq("canal_id", canal.id).order("criado_em").limit(200)
    : { data: [] };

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
      <section className="cartao">
        <div className="conversa">
          {(mensagens ?? []).length === 0 && <p className="sutil">Mande um &quot;oi&quot; para começar.</p>}
          {(mensagens ?? []).map((m) => (
            <div key={m.id} className={`balao ${m.autor}`}>
              {m.texto}
              {m.status === "erro" && <div className="sutil">(não respondida: erro)</div>}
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
    </>
  );
}
