import Link from "next/link";
import { agoraMs } from "@/lib/tempo";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { formatarDataHora } from "@/lib/agenda/disponibilidade";
import { Atualizar } from "../Atualizar";

export default async function Conversas() {
  const s = await exigirTela("/painel/conversas");
  const sb = await supabaseUsuario();
  const [{ data: conversas }, { data: empresa }] = await Promise.all([
    sb
      .from("conversas")
      .select("id, modo, pausada_ate, ultima_mensagem_em, clientes(nome, telefone), canais!inner(tipo)")
      .eq("empresa_id", s.empresaId)
      .eq("canais.tipo", "evolution")
      .order("ultima_mensagem_em", { ascending: false })
      .limit(100),
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
  ]);
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const agora = agoraMs();

  return (
    <>
      <div className="cabecalho">
        <h1>Conversas</h1>
        <p className="sutil">Acompanhe o que a IA está respondendo e assuma a conversa quando quiser.</p>
      </div>
      <Atualizar segundos={15} />
      <section className="cartao">
        {(conversas ?? []).length === 0 ? (
          <p className="sutil">Nenhuma conversa ainda.</p>
        ) : (
          <table>
            <tbody>
              {(conversas ?? []).map((c) => {
                const cliente = c.clientes as unknown as { nome: string | null; telefone: string };
                const pausada = c.pausada_ate && new Date(c.pausada_ate).getTime() > agora;
                return (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/painel/conversas/${c.id}`}>{cliente.nome ?? `+${cliente.telefone}`}</Link>
                      <div className="sutil">+{cliente.telefone}</div>
                    </td>
                    <td>
                      {c.modo === "humano" ? (
                        <span className="selo alerta">com atendente</span>
                      ) : pausada ? (
                        <span className="selo alerta">IA pausada</span>
                      ) : (
                        <span className="selo ok">IA</span>
                      )}
                    </td>
                    <td className="sutil">{formatarDataHora(new Date(c.ultima_mensagem_em), fuso)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
