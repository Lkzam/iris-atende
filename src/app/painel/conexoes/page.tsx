import { revalidatePath } from "next/cache";
import { env, temEnv } from "@/lib/env";
import { exigirTela } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { segredoAleatorio, sha256 } from "@/lib/cripto";
import { configEvolution } from "@/lib/atendimento/envio";
import { mudancaDeConexao } from "@/lib/atendimento/queda";
import { criarInstancia, configurarWebhook, desconectar, estadoConexao, obterQrCode } from "@/lib/whatsapp/evolution";
import { contaGoogleDaEmpresa } from "@/lib/google/conta";
import { listarCalendarios } from "@/lib/google/calendario";
import { Atualizar } from "../Atualizar";
import { BotaoEnviar } from "../BotaoEnviar";

function urlWebhook(token: string) {
  return `${env("APP_URL").replace(/\/$/, "")}/api/webhooks/evolution/${token}`;
}

async function canalWhatsApp(empresaId: string) {
  const { data } = await supabaseAdmin()
    .from("canais")
    .select("id, instancia, status, numero, desconectado_em, queda_avisada_em")
    .eq("empresa_id", empresaId)
    .eq("tipo", "evolution")
    .eq("ativo", true)
    .maybeSingle();
  return data;
}

/** Cria a instância na Evolution (ou reconfigura o webhook com um segredo novo) e pede o QR Code. */
async function conectarWhatsApp() {
  "use server";
  const s = await exigirTela("/painel/conexoes");
  const sb = supabaseAdmin();
  const cfg = configEvolution();
  const token = segredoAleatorio(32);
  const existente = await canalWhatsApp(s.empresaId);
  if (!existente) {
    const instancia = `iris-${s.empresaId.slice(0, 8)}-${segredoAleatorio(4)}`;
    const { error } = await sb.from("canais").insert({
      empresa_id: s.empresaId,
      tipo: "evolution",
      instancia,
      webhook_token_hash: sha256(token),
      status: "aguardando_qr",
    });
    if (error) throw error;
    await criarInstancia(cfg, instancia, urlWebhook(token));
  } else {
    // Só o hash do segredo fica guardado; para reconfigurar, gera outro.
    await sb.from("canais").update({ webhook_token_hash: sha256(token), status: "aguardando_qr" }).eq("id", existente.id);
    await configurarWebhook(cfg, existente.instancia, urlWebhook(token));
  }
  // Só aqui o QR é pedido com a conexão fechada: é isso que abre uma conexão nova na Evolution.
  // A tela, depois, só lê o QR enquanto a conexão está "conectando" (não abre outra).
  const instancia = existente?.instancia ?? (await canalWhatsApp(s.empresaId))?.instancia;
  if (instancia) await obterQrCode(cfg, instancia).catch((e) => console.error("[conexoes] qr", e));
  revalidatePath("/painel/conexoes");
}

async function desconectarWhatsApp() {
  "use server";
  const s = await exigirTela("/painel/conexoes");
  const canal = await canalWhatsApp(s.empresaId);
  if (!canal) return;
  const cfg = configEvolution();
  try {
    await desconectar(cfg, canal.instancia);
    // Espera a Evolution confirmar (até ~8 s) antes de redesenhar a tela.
    for (let i = 0; i < 8; i++) {
      if ((await estadoConexao(cfg, canal.instancia)) === "desconectado") break;
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch (e) {
    console.error("[conexoes] logout", e);
  }
  await supabaseAdmin().from("canais").update({ status: "desconectado", numero: null, desconectado_em: null, queda_avisada_em: null }).eq("id", canal.id); // saiu de propósito: sem e-mail de queda
  revalidatePath("/painel/conexoes");
}

async function desconectarGoogle() {
  "use server";
  const s = await exigirTela("/painel/conexoes");
  await supabaseAdmin().from("integracoes_google").delete().eq("empresa_id", s.empresaId);
  revalidatePath("/painel/conexoes");
}

async function escolherCalendario(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/conexoes");
  const calendario = String(form.get("calendario") ?? "primary");
  await supabaseAdmin().from("integracoes_google").update({ calendario_padrao: calendario }).eq("empresa_id", s.empresaId);
  revalidatePath("/painel/conexoes");
}

const MENSAGENS_GOOGLE: Record<string, string> = {
  ok: "Google Agenda conectado.",
  erro: "Não foi possível conectar o Google Agenda. Tente de novo.",
  sem_refresh: "O Google não liberou o acesso contínuo. Remova o app em myaccount.google.com/permissions e conecte de novo.",
};

export default async function Conexoes({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const s = await exigirTela("/painel/conexoes");
  const { google: retornoGoogle } = await searchParams;
  const evolutionPronta = temEnv("EVOLUTION_URL") && temEnv("EVOLUTION_API_KEY");
  const googlePronto = temEnv("GOOGLE_CLIENT_ID") && temEnv("GOOGLE_CLIENT_SECRET");

  // WhatsApp: estado atual e QR Code
  const canal = await canalWhatsApp(s.empresaId);
  let estado = canal?.status ?? "desconectado";
  let qr: string | null = null;
  let erroWhats: string | null = null;
  if (canal && evolutionPronta) {
    try {
      estado = await estadoConexao(configEvolution(), canal.instancia);
      if (estado !== canal.status) await supabaseAdmin().from("canais").update(mudancaDeConexao(canal, estado, new Date())).eq("id", canal.id);
      // Só lê o QR de uma conexão que já está esperando a leitura. Com a conexão fechada, pedir o QR abriria
      // outra conexão (era o que derrubava o "Desconectar" e duplicava conexões com a tela atualizando a cada 5 s).
      if (estado === "conectando") qr = (await obterQrCode(configEvolution(), canal.instancia)).imagem;
    } catch (e) {
      // O detalhe (URL e resposta da Evolution) fica só no log do servidor, não na tela do cliente.
      console.error("[conexoes] evolution", e);
      erroWhats = "O servidor do WhatsApp não respondeu. Tente de novo em alguns minutos.";
    }
  }

  // Google
  const { data: integracao } = await supabaseAdmin()
    .from("integracoes_google")
    .select("email, calendario_padrao")
    .eq("empresa_id", s.empresaId)
    .maybeSingle();
  let calendarios: { id: string; nome: string }[] = [];
  if (integracao) {
    try {
      const conta = await contaGoogleDaEmpresa(s.empresaId);
      if (conta) calendarios = (await listarCalendarios(conta.accessToken)).map((c) => ({ id: c.id, nome: c.nome }));
    } catch (e) {
      console.error("[conexoes] calendarios", e);
    }
  }

  return (
    <>
      <div className="cabecalho">
        <h1>WhatsApp e Google Agenda</h1>
      </div>

      <section className="cartao">
        <h2>WhatsApp da empresa</h2>
        {!evolutionPronta ? (
          <div className="aviso erro">O servidor ainda não tem a Evolution API configurada (EVOLUTION_URL e EVOLUTION_API_KEY).</div>
        ) : estado === "conectado" ? (
          <>
            <p>
              <span className="selo ok">conectado</span> {canal?.numero ? `+${canal.numero}` : ""}
            </p>
            <p className="sutil">
              As mensagens que chegam nesse número passam pela IA (quando ela estiver ligada). Se você responder um cliente pelo celular, a IA
              fica quieta nessa conversa por 12 horas.
            </p>
            <form action={desconectarWhatsApp}>
              <BotaoEnviar className="perigo" pendente="Desconectando...">
                Desconectar
              </BotaoEnviar>
            </form>
          </>
        ) : (
          <>
            {erroWhats && <div className="aviso erro">{erroWhats}</div>}
            {qr ? (
              <div style={{ textAlign: "center" }}>
                <p>
                  No celular da empresa: WhatsApp → <strong>Aparelhos conectados</strong> → <strong>Conectar aparelho</strong> e leia o código.
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} alt="QR Code do WhatsApp" width={264} height={264} />
                <Atualizar segundos={5} />
              </div>
            ) : estado === "conectando" ? (
              <>
                <p className="sutil">Preparando o QR Code...</p>
                <Atualizar segundos={3} />
              </>
            ) : (
              <p className="sutil">
                Use um número de WhatsApp (de preferência WhatsApp Business) só da empresa.
                {canal ? " O QR Code anterior expirou ou o WhatsApp foi desconectado: gere um novo." : ""}
              </p>
            )}
            {!qr && estado !== "conectando" && (
              <form action={conectarWhatsApp}>
                <BotaoEnviar pendente="Gerando QR Code...">{canal ? "Gerar QR Code" : "Conectar WhatsApp"}</BotaoEnviar>
              </form>
            )}
          </>
        )}
      </section>

      <section className="cartao">
        <h2>Google Agenda</h2>
        {retornoGoogle && MENSAGENS_GOOGLE[retornoGoogle] && (
          <div className={`aviso ${retornoGoogle === "ok" ? "ok" : "erro"}`}>{MENSAGENS_GOOGLE[retornoGoogle]}</div>
        )}
        {!googlePronto ? (
          <div className="aviso">O servidor ainda não tem o Google configurado (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET). A agenda do painel funciona sem ele.</div>
        ) : integracao ? (
          <>
            <p>
              <span className="selo ok">conectado</span> {integracao.email}
            </p>
            <p className="sutil">
              Os agendamentos feitos pela IA aparecem na agenda escolhida. Compromissos que você criar direto no Google também bloqueiam o
              horário. Para mudar ou cancelar um agendamento, use o painel.
            </p>
            {calendarios.length > 0 && (
              <form action={escolherCalendario} className="linha">
                <div>
                  <label htmlFor="calendario">Agenda padrão</label>
                  <select id="calendario" name="calendario" defaultValue={integracao.calendario_padrao}>
                    {calendarios.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="estreito">
                  <button type="submit">Salvar</button>
                </div>
              </form>
            )}
            <form action={desconectarGoogle} style={{ marginTop: 12 }}>
              <button type="submit" className="perigo">
                Desconectar Google
              </button>
            </form>
          </>
        ) : (
          <a className="botao" href="/api/google/conectar">
            Conectar Google Agenda
          </a>
        )}
      </section>
    </>
  );
}
