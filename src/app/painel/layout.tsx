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
import { TituloAlertas } from "./TituloAlertas";
import { podeAbrir, type Acesso } from "@/lib/acesso";
import { AbasCelular, BotaoMenuCelular, FecharMenuCelular } from "./MenuCelular";

export default async function LayoutPainel({ children }: { children: React.ReactNode }) {
  const sessao = await exigirEmpresa();
  const sb = await supabaseUsuario();
  // Tudo em paralelo: cada consulta é uma ida ao banco, e o painel se relê sozinho (alertas, conversas).
  const [{ data: abertos }, { data: caido }, assinatura, tetoLido] = await Promise.all([
    // Alertas abertos (RLS: só da empresa logada). Alta prioridade vira faixa no topo de todas as páginas.
    sb
    .from("classificacoes")
    .select("prioridade")
    .eq("empresa_id", sessao.empresaId)
    .eq("alerta", true)
    .is("resolvido_em", null)
    .limit(100),
    // WhatsApp que estava conectado e caiu: a IA parou de responder. Faixa vermelha em todas as páginas.
    sb
    .from("canais")
    .select("desconectado_em, empresas(fuso)")
    .eq("empresa_id", sessao.empresaId)
    .eq("tipo", "evolution")
    .eq("ativo", true)
    .neq("status", "conectado")
    .not("desconectado_em", "is", null)
    .limit(1)
    .maybeSingle(),
    assinaturaDaEmpresa(sessao.empresaId),
    tetoDaEmpresa(sessao.empresaId),
  ]);
  const bloqueada = assinatura?.situacao.estado === "bloqueada";
  const avisoAssinatura = assinatura && !bloqueada ? avisoDoPainel(assinatura.situacao) : null;
  const teto = bloqueada ? null : tetoLido;
  const total = abertos?.length ?? 0;
  const altas = (abertos ?? []).filter((a) => a.prioridade === "alta").length;
  const recolhida = (await cookies()).get("lateral")?.value === "recolhida";
  const acesso: Acesso = { papel: sessao.papel, telas: sessao.telas, plano: sessao.plano };
  const veAlertas = podeAbrir(acesso, "/painel/alertas");
  return (
    <div className="casca" data-lateral={recolhida ? "recolhida" : "aberta"} data-menu="fechado">
      <header className="topo-celular">
        <div className="topo-celular-marca">
          <Marca />
          <span className="topo-celular-empresa">{sessao.empresaNome}</span>
        </div>
        <BotaoMenuCelular />
      </header>
      <nav className="lateral" id="menu-painel" aria-label="Menu do painel">
        <div className="topo-lateral">
          <div className="linha-marca">
            <Marca />
            <BotaoLateral recolhidaInicial={recolhida} />
            <FecharMenuCelular />
          </div>
          <div className="empresa">{sessao.empresaNome}</div>
        </div>
        {podeAbrir(acesso, "/equipe") && (
          <Link href="/equipe" className="botao atalho-equipe" target="_blank" title="Tela da equipe">
            <Icone nome="equipe" />
            <span className="rotulo">Tela da equipe ↗</span>
          </Link>
        )}
        <Menu alertas={total} acesso={acesso} />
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
        {total > 0 && veAlertas && (
          // Fica em todas as telas enquanto houver alerta aberto: são clientes esperando uma pessoa.
          <Link href="/painel/alertas" className={altas > 0 ? "faixa-alerta" : "faixa-aviso"} role="status">
            ⚠️ {total === 1 ? "1 atendimento precisa" : `${total} atendimentos precisam`} de uma pessoa da equipe
            {altas > 0 ? ` (${altas} de prioridade alta)` : ""}. Resolver agora →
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
      <AbasCelular alertas={total} acesso={acesso} />
      <TituloAlertas total={veAlertas ? total : 0} />
    </div>
  );
}
