import Link from "next/link";
import { EMAIL_SUPORTE } from "@/lib/suporte";
import { agoraMs } from "@/lib/tempo";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { formatarDataHora } from "@/lib/agenda/disponibilidade";
import { lerPeriodo } from "@/lib/atendimento/formatos";
import { DateTime } from "luxon";
import { LigarIa } from "./LigarIa";
import { podeAbrir, temModulo } from "@/lib/acesso";

export default async function Inicio({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  const s = await exigirEmpresa();
  const sb = await supabaseUsuario();
  const agora = new Date().toISOString();

  const [empresa, canais, servicos, config, agendamentos, avisos, google, quartos, mesas] = await Promise.all([
    sb.from("empresas").select("fuso, telefone_aviso, nicho").eq("id", s.empresaId).single(),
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
    sb.from("quartos").select("id", { count: "exact", head: true }).eq("empresa_id", s.empresaId).eq("ativo", true),
    sb.from("mesas").select("id", { count: "exact", head: true }).eq("empresa_id", s.empresaId).eq("ativo", true),
  ]);
  const comServicos = temModulo(s.plano, "servicos");
  const comReservas = temModulo(s.plano, "reservas");
  const restaurante = empresa.data?.nicho === "restaurante";

  const fuso = empresa.data?.fuso ?? "America/Sao_Paulo";
  const whatsapp = (canais.data ?? []).some((c) => c.status === "conectado");
  const passos = [
    { feito: whatsapp, texto: "Conectar o WhatsApp da empresa", link: "/painel/conexoes" },
    { feito: Boolean(google.data), texto: "Conectar o Google Agenda (opcional, recomendado)", link: "/painel/conexoes" },
    ...(comServicos ? [{ feito: (servicos.count ?? 0) > 0, texto: "Cadastrar serviços e preços", link: "/painel/servicos" }] : []),
    ...(comReservas
      ? [
          restaurante
            ? { feito: (mesas.count ?? 0) > 0, texto: "Conferir as mesas e os horários de reserva", link: "/painel/mesas" }
            : { feito: (quartos.count ?? 0) + (mesas.count ?? 0) > 0, texto: "Cadastrar os quartos ou as mesas", link: "/painel/quartos" },
        ]
      : []),
    { feito: Boolean(empresa.data?.telefone_aviso), texto: "Informar o WhatsApp que recebe os avisos", link: "/painel/empresa" },
    { feito: Boolean(config.data?.ia_ativa), texto: "Testar e ligar a IA", link: "/painel/ia" },
  ];
  // Primeiros passos: só os que esta pessoa consegue abrir (o dono vê todos).
  const meusPassos = passos.filter((p) => podeAbrir(s, p.link));
  const proximos = (agendamentos.data ?? [])
    .map((a) => ({ ...a, inicio: lerPeriodo(a.periodo as string).inicio }))
    .sort((x, y) => x.inicio.getTime() - y.inicio.getTime())
    .slice(0, 10);

  const local = DateTime.fromMillis(agoraMs(), { zone: fuso }).setLocale("pt-BR");
  const saudacao = local.hour < 12 ? "Bom dia" : local.hour < 18 ? "Boa tarde" : "Boa noite";
  const feitos = meusPassos.filter((p) => p.feito).length;

  return (
    <>
      <div className="cabecalho com-acao">
        <div>
          <h1>{saudacao}!</h1>
          <p className="sutil">
            <span className="primeira-maiuscula">{local.toFormat("cccc, d 'de' LLLL")}</span> · {s.empresaNome}
          </p>
        </div>
        {podeAbrir(s, "/equipe") && (
          <Link href="/equipe" className="botao secundario" target="_blank">
            Abrir tela da equipe ↗
          </Link>
        )}
      </div>

      {aviso === "sem_acesso" && (
        <div className="aviso" role="alert">
          Você não tem acesso a essa tela, ou ela não faz parte do plano da empresa. Fale com o dono da conta.
        </div>
      )}

      {podeAbrir(s, "/painel/ia") && <LigarIa ativa={Boolean(config.data?.ia_ativa)} />}

      {(avisos.data ?? []).length > 0 && (
        <div className="aviso erro">
          Alguns avisos de agendamento não foram entregues: {avisos.data![0].erro}{" "}
          <Link href="/painel/agenda">ver agenda</Link>
        </div>
      )}

      <div className="grade">
        {meusPassos.length > 0 && feitos < meusPassos.length && (
          <section className="cartao">
            <h2>Primeiros passos</h2>
            <p className="sutil">
              {feitos} de {meusPassos.length} concluídos
            </p>
            <div className="progresso" aria-hidden="true">
              <span style={{ width: `${Math.round((feitos / meusPassos.length) * 100)}%` }} />
            </div>
            <ul className="passos">
              {meusPassos.map((p) => (
                <li key={p.texto} className={p.feito ? "feito" : ""}>
                  <Link href={p.link}>
                    <span className="marcador" aria-label={p.feito ? "feito" : "falta"}>
                      {p.feito ? "✓" : ""}
                    </span>
                    <span className="texto-passo">{p.texto}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {podeAbrir(s, "/painel/agenda") && (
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
        )}
        <section className="cartao">
          <h2>Precisa de ajuda?</h2>
          <p className="sutil">
            Para tirar dúvidas, reportar um erro ou falar com a gente sobre qualquer assunto, mande um e-mail para{" "}
            <a href={`mailto:${EMAIL_SUPORTE}`}>{EMAIL_SUPORTE}</a>. Se for um erro, conte o que estava fazendo e, se
            puder, mande um print da tela.
          </p>
        </section>
      </div>
    </>
  );
}
