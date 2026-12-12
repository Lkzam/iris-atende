import Link from "next/link";
import { DateTime } from "luxon";
import { exigirEmpresa, supabaseUsuario } from "@/lib/supabase/servidor";
import { sair } from "@/app/entrar/acoes";
import { Marca } from "@/app/Marca";
import { Menu } from "./Menu";
import { assinaturaDaEmpresa, tetoDaEmpresa } from "@/lib/assinatura/servidor";
import { avisoDoPainel } from "@/lib/assinatura/situacao";
import { TelaAssinatura } from "./assinatura/Tela";
import { EMAIL_SUPORTE } from "@/lib/suporte";
import { cookies } from "next/headers";
import { BotaoLateral } from "./BotaoLateral";
import { Icone } from "./Icone";

export default async function LayoutPainel({ children }: { children: React.ReactNode }) {
  const sessao = await exigirEmpresa();
  const sb = await supabaseUsuario();
  // Alertas abertos (RLS: só da empresa logada). Alta prioridade vira faixa no topo de todas as páginas.
  const { data: abertos } = await sb
    .from("classificacoes")
    .select("prioridade")
    .eq("empresa_id", sessao.empresaId)
    .eq("alerta", true)
    .is("resolvido_em", null)
    .limit(100);
  // WhatsApp que estava conectado e caiu: a IA parou de responder. Faixa vermelha em todas as páginas.
  const { data: caido } = await sb
    .from("canais")
    .select("desconectado_em, empresas(fuso)")
    .eq("empresa_id", sessao.empresaId)
    .eq("tipo", "evolution")
    .eq("ativo", true)
    .neq("status", "conectado")
    .not("desconectado_em", "is", null)
    .limit(1)
    .maybeSingle();
  // Quartos/Reservas aparecem para pousadas e para quem já cadastrou quarto; Mesas, para restaurantes ou quem tem mesa.
  const [{ data: nicho }, { count: quartos }, { count: mesas }] = await Promise.all([
    sb.from("empresas").select("nicho").eq("id", sessao.empresaId).single(),
    sb.from("quartos").select("id", { count: "exact", head: true }).eq("empresa_id", sessao.empresaId),
    sb.from("mesas").select("id", { count: "exact", head: true }).eq("empresa_id", sessao.empresaId),
  ]);
  const hospedagem = nicho?.nicho === "pousada" || (quartos ?? 0) > 0;
  const restaurante = nicho?.nicho === "restaurante" || (mesas ?? 0) > 0;
  const assinatura = await assinaturaDaEmpresa(sessao.empresaId);
  const bloqueada = assinatura?.situacao.estado === "bloqueada";
  const avisoAssinatura = assinatura && !bloqueada ? avisoDoPainel(assinatura.situacao) : null;
  const teto = bloqueada ? null : await tetoDaEmpresa(sessao.empresaId);
  const total = abertos?.length ?? 0;
  const altas = (abertos ?? []).filter((a) => a.prioridade === "alta").length;
  const recolhida = (await cookies()).get("lateral")?.value === "recolhida";
  return (
    <div className="casca" data-lateral={recolhida ? "recolhida" : "aberta"}>
      <nav className="lateral" aria-label="Menu do painel">
        <div className="topo-lateral">
          <div className="linha-marca">
            <Marca />
            <BotaoLateral recolhidaInicial={recolhida} />
          </div>
          <div className="empresa">{sessao.empresaNome}</div>
        </div>
        <Link href="/equipe" className="botao atalho-equipe" target="_blank" title="Tela da equipe">
          <Icone nome="equipe" />
          <span className="rotulo">Tela da equipe ↗</span>
        </Link>
        <Menu alertas={total} dono={sessao.papel === "dono"} hospedagem={hospedagem} restaurante={restaurante} />
        <div className="suporte-lateral">
          <span>Dúvidas, erros ou contato:</span>
          <a href={`mailto:${EMAIL_SUPORTE}`}>{EMAIL_SUPORTE}</a>
        </div>
        <form action={sair} className="sair">
          <button type="submit" className="fantasma" title="Sair">
            <Icone nome="sair" />
            <span className="rotulo">Sair</span>
          </button>
        </form>
      </nav>
      <main className="conteudo">
        {caido && (
          <Link href="/painel/conexoes" className="faixa-alerta" role="alert">
            📵 O WhatsApp da empresa desconectou em{" "}
            {DateTime.fromISO(caido.desconectado_em!, { zone: (caido.empresas as unknown as { fuso: string } | null)?.fuso ?? "America/Sao_Paulo" }).toFormat("dd/MM 'às' HH:mm")}.
            A IA não está respondendo os clientes. Conectar de novo →
          </Link>
        )}
        {altas > 0 && (
          <Link href="/painel/alertas" className="faixa-alerta" role="status">
            ⚠️ {altas === 1 ? "1 atendimento de prioridade alta" : `${altas} atendimentos de prioridade alta`} esperando a equipe. Ver alertas →
          </Link>
        )}
        {avisoAssinatura && (
          <Link href="/painel/assinatura" className={avisoAssinatura.urgente ? "faixa-alerta" : "faixa-aviso"} role="status">
            {avisoAssinatura.texto} Ver assinatura →
          </Link>
        )}
        {teto?.estourado ? (
          <Link href="/painel/assinatura" className="faixa-alerta" role="status">
            A IA atingiu o limite de uso do mês e está pausada até o dia 1. As mensagens chegam em Conversas para a equipe responder.
          </Link>
        ) : teto?.perto ? (
          <Link href="/painel/assinatura" className="faixa-aviso" role="status">
            A IA já usou {teto.pct}% do limite de uso do mês. Ao chegar em 100%, ela pausa até o dia 1.
          </Link>
        ) : null}
        {bloqueada ? (
          // Conta bloqueada: qualquer página do painel vira a tela de assinatura (os dados continuam guardados).
          <>
            <div className="cabecalho">
              <h1>Assinatura</h1>
            </div>
            <TelaAssinatura />
          </>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
