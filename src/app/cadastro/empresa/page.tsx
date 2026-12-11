import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirSessao, supabaseUsuario } from "@/lib/supabase/servidor";
import { TEMPLATES } from "@/lib/templates";
import { BotaoEnviar } from "@/app/painel/BotaoEnviar";

async function cadastrarEmpresa(form: FormData) {
  "use server";
  const dados = z
    .object({
      nome: z.string().trim().min(2).max(120),
      nicho: z.enum(["salao", "clinica_odontologica", "outro"]),
      telefone_aviso: z.string().transform((t) => t.replace(/\D/g, "")).pipe(z.string().regex(/^\d{10,15}$/)),
      profissional: z.string().trim().min(1).max(80),
    })
    .parse(Object.fromEntries(form));

  const sb = await supabaseUsuario();
  const { data: empresaId, error } = await sb.rpc("criar_empresa", { p_nome: dados.nome, p_nicho: dados.nicho });
  // Clique duplo ou outra aba: a empresa já foi criada pelo primeiro pedido (um login = uma empresa).
  if (error?.message.includes("empresa_ja_existe")) redirect("/painel");
  if (error) throw error;
  await sb.from("empresas").update({ telefone_aviso: dados.telefone_aviso }).eq("id", empresaId);

  // Aplica o template do nicho: serviços, primeiro profissional com expediente e textos da IA.
  const t = TEMPLATES[dados.nicho];
  const { data: servicos } = await sb
    .from("servicos")
    .insert(t.servicos.map((s) => ({ ...s, empresa_id: empresaId })))
    .select("id");
  const { data: prof } = await sb.from("profissionais").insert({ empresa_id: empresaId, nome: dados.profissional }).select("id").single();
  if (prof && servicos) {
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
  redirect("/painel");
}

export default async function CadastroEmpresa() {
  const sessao = await exigirSessao();
  if (sessao.empresaId) redirect("/painel");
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
            <option value="outro">Outro</option>
          </select>
          <label htmlFor="profissional">Nome do primeiro profissional</label>
          <input id="profissional" name="profissional" required placeholder="Maria" />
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
