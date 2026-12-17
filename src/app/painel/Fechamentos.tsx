import Link from "next/link";
import { DateTime } from "luxon";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { lerPeriodo } from "@/lib/atendimento/formatos";
import { areasQueFecham, nomeDaArea } from "@/lib/fechamentos";
import { agoraMs } from "@/lib/tempo";
import { adicionarFechamento, removerFechamento } from "./acoes-fechamento";
import { BotaoEnviar } from "./BotaoEnviar";

const TEXTOS = {
  quartos: { titulo: "Dias em que a pousada fecha", exemplo: "Recesso, reforma...", alvo: "a pousada" },
  mesas: { titulo: "Dias em que o restaurante fecha", exemplo: "Feriado, evento fechado...", alvo: "o restaurante" },
};

/** Lista e programa fechamentos de dias inteiros só desta parte do negócio. Os fechamentos "Tudo" aparecem também. */
export async function Fechamentos({ area }: { area: "quartos" | "mesas" }) {
  const s = await exigirTela("/painel/quartos");
  const sb = await supabaseUsuario();
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const agora = new Date(agoraMs()).toISOString();
  const { data } = await sb
    .from("bloqueios")
    .select("id, periodo, motivo, area")
    .eq("empresa_id", s.empresaId)
    .is("profissional_id", null)
    .in("area", areasQueFecham(area))
    .overlaps("periodo", `[${agora},)`)
    .order("periodo");
  const t = TEXTOS[area];
  const dia = (d: Date) => DateTime.fromJSDate(d, { zone: fuso }).setLocale("pt-BR").toFormat("ccc dd/MM/yyyy");

  return (
    <section className="cartao">
      <h2>{t.titulo}</h2>
      <p className="sutil">
        Feche dias inteiros só para {t.alvo}: a IA não oferece nem aceita reserva nesses dias, e o resto do negócio continua funcionando.
        Para fechar tudo de uma vez (agenda, quartos e mesas), use “Folgas, feriados e bloqueios” em{" "}
        <Link href="/painel/profissionais">Profissionais e horários</Link>.
      </p>
      {(data ?? []).length > 0 && (
        <table>
          <tbody>
            {(data ?? []).map((b) => {
              const { inicio, fim } = lerPeriodo(b.periodo as string);
              const ultimo = new Date(fim.getTime() - 1);
              return (
                <tr key={b.id}>
                  <td>{dia(inicio) === dia(ultimo) ? dia(inicio) : `${dia(inicio)} até ${dia(ultimo)}`}</td>
                  <td>{b.area === area ? "" : nomeDaArea(b.area as string)}</td>
                  <td>{b.motivo}</td>
                  <td>
                    <form action={removerFechamento}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="area" value={area} />
                      <button className="perigo" type="submit">
                        Remover
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <form action={adicionarFechamento}>
        <input type="hidden" name="area" value={area} />
        <div className="linha">
          <div className="estreito">
            <label htmlFor={`fech_de_${area}`}>Do dia</label>
            <input id={`fech_de_${area}`} type="date" name="de" required />
          </div>
          <div className="estreito">
            <label htmlFor={`fech_ate_${area}`}>Até o dia</label>
            <input id={`fech_ate_${area}`} type="date" name="ate" required />
          </div>
          <div>
            <label htmlFor={`fech_motivo_${area}`}>Motivo (opcional)</label>
            <input id={`fech_motivo_${area}`} name="motivo" maxLength={120} placeholder={t.exemplo} />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <BotaoEnviar pendente="Fechando...">Fechar esses dias</BotaoEnviar>
        </div>
      </form>
    </section>
  );
}
