import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirSessao, supabaseUsuario } from "@/lib/supabase/servidor";
import { TEMPLATES } from "@/lib/templates";
import { BotaoEnviar } from "@/app/painel/BotaoEnviar";
import { OpcoesPlano } from "@/app/OpcoesPlano";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { precosDosPlanos } from "@/lib/assinatura/servidor";

async function cadastrarEmpresa(form: FormData) {
  "use server";
  const dados = z
    .object({
      nome: z.string().trim().min(2).max(120),
      nicho: z.enum(["salao", "clinica_odontologica", "pousada", "restaurante", "outro"]),
      telefone_aviso: z.string().transform((t) => t.replace(/\D/g, "")).pipe(z.string().regex(/^\d{10,15}$/)),
      profissional: z.string().trim().max(80),
      plano: z.enum(["servicos", "reservas", "completo"]),
    })
    // Quem vai agendar serviços precisa de pelo menos um profissional.
    .refine((d) => d.plano === "reservas" || d.profissional.length > 0, { path: ["profissional"] })
    .parse(Object.fromEntries(form));

  const sb = await supabaseUsuario();
  const { data: empresaId, error } = await sb.rpc("criar_empresa", { p_nome: dados.nome, p_nicho: dados.nicho });
  // Clique duplo ou outra aba: a empresa já foi criada pelo primeiro pedido (um login = uma empresa).
  if (error?.message.includes("empresa_ja_existe")) redirect("/painel");
  if (error) throw error;
  await sb.from("empresas").update({ telefone_aviso: dados.telefone_aviso }).eq("id", empresaId);
  // Plano escolhido: telas do painel e valor da assinatura (só o servidor grava).
  const { error: erroPlano } = await supabaseAdmin().rpc("definir_plano", { p_empresa: empresaId, p_plano: dados.plano });
  if (erroPlano) console.error("[cadastro] plano", erroPlano);

  // Aplica o template do nicho: serviços, primeiro profissional com expediente e textos da IA.
  const t = TEMPLATES[dados.nicho];
  if (t.quartos?.length) await sb.from("quartos").insert(t.quartos.map((q) => ({ ...q, empresa_id: empresaId })));
  if (t.mesas?.length) await sb.from("mesas").insert(t.mesas.map((m) => ({ ...m, empresa_id: empresaId })));
  if (t.horariosMesa) {
    const h = t.horariosMesa;
    await sb
      .from("mesa_horarios")
      .insert(h.dias.flatMap((dia) => h.faixas.map((f) => ({ empresa_id: empresaId, dia_semana: dia, inicio: f.inicio, fim: f.fim }))));
  }
  const { data: servicos } = t.servicos.length
    ? await sb
        .from("servicos")
        .insert(t.servicos.map((s) => ({ ...s, empresa_id: empresaId })))
        .select("id")
    : { data: null };
  const { data: prof } = dados.profissional
    ? await sb.from("profissionais").insert({ empresa_id: empresaId, nome: dados.profissional }).select("id").single()
    : { data: null };
  if (prof && servicos?.length) {
    await sb
      .from("profissional_servicos")
      .insert(servicos.map((s) => ({ empresa_id: empresaId, profissional_id: prof.id, servico_id: s.id })));
    await sb.from("horarios_trabalho").insert(
      t.expediente.dias.map((dia) => ({
        empresa_id: empresaId,
        profissional_id: prof.id,
        dia_semana: dia,
        inicio: t.expediente.inicio,
        fim: t.expediente.fim,
      })),
    );
  }
  await sb
    .from("config_ia")
    .update({ tom: t.tom, boas_vindas: t.boasVindas, faq: t.faq, regras: t.regras })
    .eq("empresa_id", empresaId);
  redirect(t.quartos?.length ? "/painel/quartos" : t.mesas?.length ? "/painel/mesas" : "/painel");
}

export default async function CadastroEmpresa() {
  const sessao = await exigirSessao();
  if (sessao.empresaId) redirect("/painel");
  const precos = await precosDosPlanos();
  return (
    <main className="centro">
      <div className="cartao">
        <h1>Sua empresa</h1>
        <p className="sutil">Vamos começar com um modelo pronto do seu nicho. Depois você ajusta tudo no painel.</p>
        <form action={cadastrarEmpresa}>
          <label htmlFor="nome">Nome da empresa</label>
          <input id="nome" name="nome" required minLength={2} placeholder="Salão da Maria" />
          <label htmlFor="nicho">Nicho</label>
          <select id="nicho" name="nicho" defaultValue="salao">
            <option value="salao">Salão de beleza</option>
            <option value="clinica_odontologica">Clínica odontológica</option>
            <option value="pousada">Pousada / hospedagem</option>
            <option value="restaurante">Restaurante (reserva de mesa)</option>
            <option value="outro">Outro</option>
          </select>
          <span className="rotulo-campo">O que você vai usar?</span>
          <OpcoesPlano precos={precos} atual="servicos" />
          <p className="sutil">Dá para trocar depois em Assinatura. Todos começam com o teste grátis.</p>
          <label htmlFor="profissional">Nome do primeiro profissional</label>
          <input id="profissional" name="profissional" placeholder="Maria" maxLength={80} />
          <p className="sutil">Obrigatório nos planos Serviços e Completo. No plano Reservas pode deixar em branco: as reservas são por quarto ou por mesa.</p>
          <label htmlFor="telefone_aviso">WhatsApp que recebe os avisos de agendamento</label>
          <input id="telefone_aviso" name="telefone_aviso" required placeholder="55 11 99999-9999" inputMode="tel" />
          <p className="sutil">Com DDI e DDD. É para onde vai a mensagem &quot;FULANO marcado dia X às Y&quot;.</p>
          <div style={{ marginTop: 16 }}>
            <BotaoEnviar pendente="Criando a empresa…">Criar empresa</BotaoEnviar>
          </div>
        </form>
      </div>
    </main>
  );
}
