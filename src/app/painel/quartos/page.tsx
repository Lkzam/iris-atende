import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { centavosEmReais } from "@/lib/reservas/regras";
import { regrasDeHospedagem } from "@/lib/reservas/config";
import { Fechamentos } from "../Fechamentos";
import { BotaoEnviar } from "../BotaoEnviar";

function centavos(preco: string): number {
  const n = Number(preco.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0) throw new Error("Diária inválida.");
  return Math.round(n * 100);
}

const esquemaQuarto = z.object({
  nome: z.string().trim().min(1).max(80),
  descricao: z.string().trim().max(600).optional(),
  quantidade: z.coerce.number().int().min(1).max(500),
  hospedes_max: z.coerce.number().int().min(1).max(30),
  diaria: z.string().trim().min(1),
});

async function adicionar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/quartos");
  const d = esquemaQuarto.parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { error } = await sb.from("quartos").insert({
    empresa_id: s.empresaId,
    nome: d.nome,
    descricao: d.descricao || null,
    quantidade: d.quantidade,
    hospedes_max: d.hospedes_max,
    diaria_centavos: centavos(d.diaria),
  });
  if (error) throw error;
  revalidatePath("/painel/quartos");
  revalidatePath("/painel", "layout");
}

async function salvar(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/quartos");
  const id = z.uuid().parse(form.get("id"));
  const d = esquemaQuarto.parse(Object.fromEntries(form));
  const sb = await supabaseUsuario();
  const { error } = await sb
    .from("quartos")
    .update({
      nome: d.nome,
      descricao: d.descricao || null,
      quantidade: d.quantidade,
      hospedes_max: d.hospedes_max,
      diaria_centavos: centavos(d.diaria),
      ativo: form.get("ativo") === "on",
    })
    .eq("empresa_id", s.empresaId)
    .eq("id", id);
  if (error) throw error;
  revalidatePath("/painel/quartos");
  redirect("/painel/quartos?aviso=salvo");
}

async function salvarRegras(form: FormData) {
  "use server";
  const s = await exigirTela("/painel/quartos");
  const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
  const d = z
    .object({
      reserva_checkin: hora,
      reserva_checkout: hora,
      reserva_min_noites: z.coerce.number().int().min(1).max(30),
      reserva_max_noites: z.coerce.number().int().min(1).max(90),
      reserva_sinal_pct: z.coerce.number().int().min(0).max(100),
      reserva_sinal_prazo_horas: z.coerce.number().int().min(1).max(168),
    })
    .parse(Object.fromEntries(form));
  if (d.reserva_max_noites < d.reserva_min_noites) redirect("/painel/quartos?aviso=noites");
  const sb = await supabaseUsuario();
  if (d.reserva_sinal_pct > 0) {
    const { data: cfg } = await sb.from("config_ia").select("pagamento_pix_chave").eq("empresa_id", s.empresaId).single();
    if (!cfg?.pagamento_pix_chave?.trim()) redirect("/painel/quartos?aviso=sem_pix");
  }
  const { error } = await sb.from("config_ia").update(d).eq("empresa_id", s.empresaId);
  if (error) throw error;
  revalidatePath("/painel/quartos");
  redirect("/painel/quartos?aviso=regras");
}

const AVISOS: Record<string, { classe: string; texto: string }> = {
  fechamento: { classe: "ok", texto: "Dias fechados. A IA não aceita reserva de quarto nesses dias." },
  fechamento_removido: { classe: "ok", texto: "Fechamento removido. Os dias voltaram a aceitar reserva." },
  fechamento_datas: { classe: "erro", texto: "O último dia precisa ser igual ou depois do primeiro." },
  salvo: { classe: "ok", texto: "Quarto salvo." },
  regras: { classe: "ok", texto: "Regras da hospedagem salvas." },
  noites: { classe: "erro", texto: "O máximo de noites precisa ser igual ou maior que o mínimo." },
  sem_pix: {
    classe: "erro",
    texto: "Para cobrar sinal, cadastre antes a chave Pix em Dados da empresa → Pagamento. As regras não foram salvas.",
  },
};

export default async function Quartos({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const s = await exigirTela("/painel/quartos");
  const sb = await supabaseUsuario();
  const { aviso } = await searchParams;
  const [{ data: quartos }, { data: cfg }] = await Promise.all([
    sb.from("quartos").select("*").eq("empresa_id", s.empresaId).order("criado_em"),
    sb.from("config_ia").select("*").eq("empresa_id", s.empresaId).single(),
  ]);
  const regras = regrasDeHospedagem(cfg ?? {});
  const temPix = Boolean((cfg?.pagamento_pix_chave as string | null)?.trim());
  const msg = aviso ? AVISOS[aviso] : undefined;
  const total = (quartos ?? []).filter((q) => q.ativo).reduce((n, q) => n + q.quantidade, 0);

  return (
    <>
      <div className="cabecalho">
        <h1>Quartos</h1>
        <p className="sutil">
          Cadastre cada <strong>tipo</strong> de quarto e quantos você tem dele. A IA reserva até lotar: com 3 quartos “Casal”, ela aceita
          3 reservas de Casal na mesma noite e recusa a quarta.
        </p>
      </div>
      {msg && <div className={`aviso ${msg.classe}`}>{msg.texto}</div>}

      <section className="cartao">
        <h2>Tipos de quarto {total > 0 && <span className="sutil">· {total} quartos no total</span>}</h2>
        {(quartos ?? []).length === 0 && <p className="sutil">Nenhum quarto ainda. Adicione o primeiro abaixo.</p>}
        <div className="lista-quartos">
          {(quartos ?? []).map((q) => (
            <form action={salvar} key={q.id} className={`quarto-linha${q.ativo ? "" : " inativo"}`}>
              <input type="hidden" name="id" value={q.id} />
              <div className="linha">
                <div>
                  <label>Nome</label>
                  <input name="nome" defaultValue={q.nome} required maxLength={80} />
                </div>
                <div className="estreito">
                  <label>Quantidade</label>
                  <input name="quantidade" type="number" min={1} max={500} defaultValue={q.quantidade} required />
                </div>
                <div className="estreito">
                  <label>Hóspedes (máx.)</label>
                  <input name="hospedes_max" type="number" min={1} max={30} defaultValue={q.hospedes_max} required />
                </div>
                <div className="estreito">
                  <label>Diária (R$)</label>
                  <input name="diaria" defaultValue={(q.diaria_centavos / 100).toFixed(2).replace(".", ",")} required inputMode="decimal" />
                </div>
              </div>
              <label>Descrição para a IA (opcional)</label>
              <input name="descricao" defaultValue={q.descricao ?? ""} maxLength={600} placeholder="Cama de casal, ar-condicionado, varanda com vista..." />
              <div className="linha-form" style={{ marginTop: 10 }}>
                <label style={{ fontWeight: 400, margin: 0 }}>
                  <input type="checkbox" name="ativo" defaultChecked={q.ativo} style={{ width: "auto", minHeight: 0, marginRight: 6, flex: "none" }} />
                  Ativo (a IA oferece)
                </label>
                <span className="sutil">{centavosEmReais(q.diaria_centavos)} por noite</span>
                <BotaoEnviar className="secundario" pendente="Salvando...">
                  Salvar
                </BotaoEnviar>
              </div>
            </form>
          ))}
        </div>
      </section>

      <section className="cartao">
        <h2>Adicionar tipo de quarto</h2>
        <form action={adicionar}>
          <div className="linha">
            <div>
              <label htmlFor="nome">Nome</label>
              <input id="nome" name="nome" required maxLength={80} placeholder="Quarto casal" />
            </div>
            <div className="estreito">
              <label htmlFor="quantidade">Quantidade</label>
              <input id="quantidade" name="quantidade" type="number" min={1} max={500} defaultValue={1} required />
            </div>
            <div className="estreito">
              <label htmlFor="hospedes_max">Hóspedes (máx.)</label>
              <input id="hospedes_max" name="hospedes_max" type="number" min={1} max={30} defaultValue={2} required />
            </div>
            <div className="estreito">
              <label htmlFor="diaria">Diária (R$)</label>
              <input id="diaria" name="diaria" required inputMode="decimal" placeholder="250,00" />
            </div>
          </div>
          <label htmlFor="descricao">Descrição para a IA (opcional)</label>
          <input id="descricao" name="descricao" maxLength={600} placeholder="Cama de casal, ar-condicionado, café da manhã incluso..." />
          <div style={{ marginTop: 14 }}>
            <BotaoEnviar pendente="Adicionando...">Adicionar</BotaoEnviar>
          </div>
        </form>
      </section>

      <section className="cartao">
        <h2>Regras da hospedagem</h2>
        <form action={salvarRegras}>
          <div className="linha">
            <div className="estreito">
              <label htmlFor="reserva_checkin">Check-in a partir de</label>
              <input id="reserva_checkin" name="reserva_checkin" type="time" defaultValue={regras.checkin} required />
            </div>
            <div className="estreito">
              <label htmlFor="reserva_checkout">Check-out até</label>
              <input id="reserva_checkout" name="reserva_checkout" type="time" defaultValue={regras.checkout} required />
            </div>
            <div className="estreito">
              <label htmlFor="reserva_min_noites">Mínimo de noites</label>
              <input id="reserva_min_noites" name="reserva_min_noites" type="number" min={1} max={30} defaultValue={regras.minNoites} required />
            </div>
            <div className="estreito">
              <label htmlFor="reserva_max_noites">Máximo de noites</label>
              <input id="reserva_max_noites" name="reserva_max_noites" type="number" min={1} max={90} defaultValue={regras.maxNoites} required />
            </div>
          </div>
          <div className="linha">
            <div className="estreito">
              <label htmlFor="reserva_sinal_pct">Sinal para garantir (%)</label>
              <input id="reserva_sinal_pct" name="reserva_sinal_pct" type="number" min={0} max={100} defaultValue={regras.sinalPct} required />
            </div>
            <div className="estreito">
              <label htmlFor="reserva_sinal_prazo_horas">Prazo para pagar o sinal (horas)</label>
              <input
                id="reserva_sinal_prazo_horas"
                name="reserva_sinal_prazo_horas"
                type="number"
                min={1}
                max={168}
                defaultValue={regras.sinalPrazoHoras}
                required
              />
            </div>
          </div>
          <p className="sutil" style={{ marginTop: 8 }}>
            Sinal 0 = a reserva já sai confirmada. Com sinal, a IA manda a chave Pix e a reserva fica <strong>aguardando sinal</strong>,
            segurando o quarto. Você confere no banco e clica em “Sinal recebido” em <Link href="/painel/reservas">Reservas</Link>. Se não
            for marcado no prazo, a reserva é cancelada sozinha e o quarto volta a ficar livre.
            {!temPix && (
              <>
                {" "}
                <strong>Para usar sinal, cadastre a chave Pix em <Link href="/painel/empresa#bloco-pagamento">Dados da empresa</Link>.</strong>
              </>
            )}
          </p>
          <div style={{ marginTop: 12 }}>
            <BotaoEnviar pendente="Salvando...">Salvar regras</BotaoEnviar>
          </div>
        </form>
      </section>

      <Fechamentos area="quartos" />
    </>
  );
}
