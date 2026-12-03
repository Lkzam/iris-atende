import { revalidatePath } from "next/cache";
import Link from "next/link";
import { z } from "zod";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";

const esquema = z.object({
  nome_assistente: z.string().trim().min(1).max(40),
  tom: z.string().trim().max(600),
  boas_vindas: z.string().trim().max(600),
  faq: z.string().trim().max(6000),
  regras: z.string().trim().max(3000),
  antecedencia_min_horas: z.coerce.number().int().min(0).max(168),
  janela_dias: z.coerce.number().int().min(1).max(180),
  intervalo_slots_min: z.coerce.number().refine((n) => [10, 15, 20, 30, 60].includes(n)),
  antecedencia_alteracao_horas: z.coerce.number().int().min(0).max(168),
});

const OPCOES_FLUXO = ["pedir_nome", "ia_pode_remarcar", "ia_pode_cancelar"] as const;

async function salvar(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
  const d = esquema.parse(Object.fromEntries(form));
  const fluxo = Object.fromEntries(OPCOES_FLUXO.map((k) => [k, form.get(k) === "on"]));
  const sb = await supabaseUsuario();
  const { error } = await sb.from("config_ia").update({ ...d, ...fluxo }).eq("empresa_id", s.empresaId);
  if (error) throw error;
  revalidatePath("/painel/ia");
}

async function publicar(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  await sb.from("config_ia").update({ ia_ativa: form.get("ativa") === "true" }).eq("empresa_id", s.empresaId);
  revalidatePath("/painel/ia");
  revalidatePath("/painel");
}

export default async function ConfigIa() {
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  const { data: c } = await sb.from("config_ia").select("*").eq("empresa_id", s.empresaId).single();
  if (!c) return null;

  return (
    <>
      <div className="cabecalho">
        <h1>Comportamento da IA</h1>
        <p className="sutil">
          Você ajusta o jeito de falar e as informações da empresa. As regras de segurança (não inventar preço, confirmar antes de agendar,
          não pedir dados sensíveis, chamar uma pessoa quando precisar) são fixas e valem sempre.
        </p>
      </div>

      <section className={`aviso ${c.ia_ativa ? "ok" : ""}`}>
        <form action={publicar} className="linha" style={{ alignItems: "center" }}>
          <div>
            {c.ia_ativa ? (
              <strong>A IA está respondendo os clientes no WhatsApp.</strong>
            ) : (
              <>
                <strong>A IA está desligada.</strong> Teste no <Link href="/painel/simulador">simulador</Link> e ligue quando estiver bom.
              </>
            )}
          </div>
          <input type="hidden" name="ativa" value={String(!c.ia_ativa)} />
          <div className="estreito">
            <button type="submit" className={c.ia_ativa ? "perigo" : ""}>
              {c.ia_ativa ? "Desligar IA" : "Ligar IA"}
            </button>
          </div>
        </form>
      </section>

      <form action={salvar} className="cartao">
        <div className="linha">
          <div>
            <label htmlFor="nome_assistente">Nome da assistente</label>
            <input id="nome_assistente" name="nome_assistente" defaultValue={c.nome_assistente} required />
          </div>
          <div className="estreito">
            <label htmlFor="antecedencia_min_horas">Antecedência mínima (h)</label>
            <input id="antecedencia_min_horas" name="antecedencia_min_horas" type="number" min={0} max={168} defaultValue={c.antecedencia_min_horas} />
          </div>
          <div className="estreito">
            <label htmlFor="janela_dias">Agenda aberta até (dias)</label>
            <input id="janela_dias" name="janela_dias" type="number" min={1} max={180} defaultValue={c.janela_dias} />
          </div>
          <div className="estreito">
            <label htmlFor="intervalo_slots_min">Horários de quanto em quanto</label>
            <select id="intervalo_slots_min" name="intervalo_slots_min" defaultValue={String(c.intervalo_slots_min)}>
              {[10, 15, 20, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </div>
        </div>
        <h2 style={{ marginTop: 18 }}>Fluxo do atendimento</h2>
        <p className="sutil">
          Como a conversa anda: o cliente pergunta → a IA mostra serviços e preços → consulta horários livres → confirma o resumo com o
          cliente → agenda → você recebe o aviso no WhatsApp. Estas opções são aplicadas pelo sistema, não só pela IA.{" "}
          <Link href="/painel/fluxo">Ver no mapa do atendimento</Link>
        </p>
        <label style={{ fontWeight: 400 }}>
          <input type="checkbox" name="pedir_nome" defaultChecked={c.pedir_nome} /> Pedir o nome do cliente antes de agendar
        </label>
        <label style={{ fontWeight: 400 }}>
          <input type="checkbox" name="ia_pode_remarcar" defaultChecked={c.ia_pode_remarcar} /> A IA pode remarcar (senão passa para a equipe)
        </label>
        <label style={{ fontWeight: 400 }}>
          <input type="checkbox" name="ia_pode_cancelar" defaultChecked={c.ia_pode_cancelar} /> A IA pode cancelar (senão passa para a equipe)
        </label>
        <div className="linha">
          <div className="estreito">
            <label htmlFor="antecedencia_alteracao_horas">Remarcar/cancelar pela IA até (horas antes)</label>
            <input
              id="antecedencia_alteracao_horas"
              name="antecedencia_alteracao_horas"
              type="number"
              min={0}
              max={168}
              defaultValue={c.antecedencia_alteracao_horas}
            />
          </div>
        </div>
        <p className="sutil">0 = a qualquer momento. Com 24, quem pedir para cancelar no mesmo dia é atendido por uma pessoa.</p>

        <h2 style={{ marginTop: 18 }}>Jeito de falar e informações</h2>
        <label htmlFor="tom">Tom de voz</label>
        <textarea id="tom" name="tom" defaultValue={c.tom} placeholder="Ex.: simpática, informal, usa emojis com moderação" />
        <label htmlFor="boas_vindas">Mensagem de boas-vindas</label>
        <textarea id="boas_vindas" name="boas_vindas" defaultValue={c.boas_vindas} />
        <label htmlFor="faq">Perguntas frequentes e informações</label>
        <textarea
          id="faq"
          name="faq"
          defaultValue={c.faq}
          style={{ minHeight: 160 }}
          placeholder={"Estacionamento: tem na rua.\nFormas de pagamento: Pix e cartão."}
        />
        <label htmlFor="regras">Regras da empresa</label>
        <textarea id="regras" name="regras" defaultValue={c.regras} placeholder="Ex.: não agendar coloração aos sábados." />
        <div style={{ marginTop: 14 }}>
          <button type="submit">Salvar</button>
        </div>
      </form>
    </>
  );
}
