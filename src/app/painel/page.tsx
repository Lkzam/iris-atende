import Link from "next/link";
import { agoraMs } from "@/lib/tempo";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { formatarDataHora } from "@/lib/agenda/disponibilidade";
import { lerPeriodo } from "@/lib/atendimento/formatos";

export default async function Inicio() {
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  const agora = new Date().toISOString();

  const [empresa, canais, servicos, config, agendamentos, avisos, google] = await Promise.all([
    sb.from("empresas").select("fuso, telefone_aviso").eq("id", s.empresaId).single(),
    sb.from("canais").select("status").eq("empresa_id", s.empresaId).eq("tipo", "evolution"),
    sb.from("servicos").select("id", { count: "exact", head: true }).eq("empresa_id", s.empresaId).eq("ativo", true),
    sb.from("config_ia").select("ia_ativa").eq("empresa_id", s.empresaId).single(),
    sb
      .from("agendamentos")
      .select("id, periodo, clientes(nome, telefone), servicos(nome), profissionais(nome)")
      .eq("empresa_id", s.empresaId)
      .eq("status", "confirmado")
      .overlaps("periodo", `[${agora},${new Date(agoraMs() + 14 * 86_400_000).toISOString()})`)
      .limit(50),
    sb.from("notificacoes").select("id, tipo, erro, criado_em").eq("empresa_id", s.empresaId).eq("status", "erro").order("criado_em", { ascending: false }).limit(5),
    supabaseAdmin().from("integracoes_google").select("email").eq("empresa_id", s.empresaId).maybeSingle(),
  ]);

  const fuso = empresa.data?.fuso ?? "America/Sao_Paulo";
  const whatsapp = (canais.data ?? []).some((c) => c.status === "conectado");
  const passos = [
    { feito: whatsapp, texto: "Conectar o WhatsApp da empresa", link: "/painel/conexoes" },
    { feito: Boolean(google.data), texto: "Conectar o Google Agenda (opcional, recomendado)", link: "/painel/conexoes" },
    { feito: (servicos.count ?? 0) > 0, texto: "Cadastrar serviços e preços", link: "/painel/servicos" },
    { feito: Boolean(empresa.data?.telefone_aviso), texto: "Informar o WhatsApp que recebe os avisos", link: "/painel/empresa" },
    { feito: Boolean(config.data?.ia_ativa), texto: "Testar e ligar a IA", link: "/painel/ia" },
  ];
  const proximos = (agendamentos.data ?? [])
    .map((a) => ({ ...a, inicio: lerPeriodo(a.periodo as string).inicio }))
    .sort((x, y) => x.inicio.getTime() - y.inicio.getTime())
    .slice(0, 10);

  return (
    <>
      <div className="cabecalho">
        <h1>Olá!</h1>
        <p className="sutil">Resumo do atendimento da {s.empresaNome}.</p>
      </div>

      {(avisos.data ?? []).length > 0 && (
        <div className="aviso erro">
          Alguns avisos de agendamento não foram entregues: {avisos.data![0].erro}{" "}
          <Link href="/painel/agenda">ver agenda</Link>
        </div>
      )}

      <div className="grade">
        <section className="cartao">
          <h2>Primeiros passos</h2>
          <table>
            <tbody>
              {passos.map((p) => (
                <tr key={p.texto}>
                  <td>
                    <span className={`selo ${p.feito ? "ok" : "alerta"}`}>{p.feito ? "feito" : "falta"}</span>
                  </td>
                  <td>
                    <Link href={p.link}>{p.texto}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="cartao">
          <h2>Próximos agendamentos</h2>
          {proximos.length === 0 ? (
            <p className="sutil">Nenhum agendamento nos próximos 14 dias.</p>
          ) : (
            <table>
              <tbody>
                {proximos.map((a) => {
                  const c = a.clientes as unknown as { nome: string | null; telefone: string };
                  return (
                    <tr key={a.id}>
                      <td>{formatarDataHora(a.inicio, fuso)}</td>
                      <td>
                        {c.nome ?? `+${c.telefone}`}
                        <br />
                        <span className="sutil">
                          {(a.servicos as unknown as { nome: string }).nome} · {(a.profissionais as unknown as { nome: string }).nome}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
