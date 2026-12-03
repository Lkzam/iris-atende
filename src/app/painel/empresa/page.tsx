import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";

const FUSOS = [
  "America/Sao_Paulo",
  "America/Bahia",
  "America/Fortaleza",
  "America/Recife",
  "America/Belem",
  "America/Manaus",
  "America/Cuiaba",
  "America/Campo_Grande",
  "America/Porto_Velho",
  "America/Boa_Vista",
  "America/Rio_Branco",
  "America/Noronha",
];

const esquema = z.object({
  nome: z.string().trim().min(1).max(120),
  endereco: z.string().trim().max(300),
  fuso: z.enum(FUSOS as [string, ...string[]]),
  telefone_aviso: z.string().trim().max(30),
});

async function salvar(form: FormData) {
  "use server";
  const s = await exigirEmpresa();
  const d = esquema.parse(Object.fromEntries(form));
  const telefone = d.telefone_aviso.replace(/\D/g, "");
  const sb = await supabaseUsuario();
  await sb
    .from("empresas")
    .update({
      nome: d.nome,
      endereco: d.endereco || null,
      fuso: d.fuso,
      // Número brasileiro sem DDI ganha o 55.
      telefone_aviso: telefone ? (telefone.length <= 11 ? `55${telefone}` : telefone) : null,
    })
    .eq("id", s.empresaId);
  revalidatePath("/painel", "layout");
}

export default async function Empresa() {
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  const { data: e } = await sb.from("empresas").select("nome, endereco, fuso, telefone_aviso").eq("id", s.empresaId).single();
  if (!e) return null;

  return (
    <>
      <div className="cabecalho">
        <h1>Dados da empresa</h1>
      </div>
      <form action={salvar} className="cartao">
        <label htmlFor="nome">Nome</label>
        <input id="nome" name="nome" defaultValue={e.nome} required />
        <label htmlFor="endereco">Endereço (a IA informa quando perguntarem)</label>
        <input id="endereco" name="endereco" defaultValue={e.endereco ?? ""} />
        <div className="linha">
          <div>
            <label htmlFor="telefone_aviso">WhatsApp que recebe os avisos de agendamento</label>
            <input id="telefone_aviso" name="telefone_aviso" defaultValue={e.telefone_aviso ?? ""} placeholder="(11) 99999-9999" inputMode="tel" />
          </div>
          <div>
            <label htmlFor="fuso">Fuso horário</label>
            <select id="fuso" name="fuso" defaultValue={e.fuso}>
              {FUSOS.map((f) => (
                <option key={f} value={f}>
                  {f.replace("America/", "").replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="sutil">
          Use um número diferente do WhatsApp conectado à IA (por exemplo, o celular do dono): os avisos são enviados pelo número da empresa.
        </p>
        <div style={{ marginTop: 14 }}>
          <button type="submit">Salvar</button>
        </div>
      </form>
    </>
  );
}
