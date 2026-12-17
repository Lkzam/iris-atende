import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { agoraMs } from "@/lib/tempo";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { lerPeriodo } from "@/lib/atendimento/formatos";
import { areasQueFecham } from "@/lib/fechamentos";
import { montarDiaDaEquipe, type ColunaDia } from "@/lib/agenda/dia-da-equipe";
import { Marca } from "@/app/Marca";
import { Atualizar } from "@/app/painel/Atualizar";
import { Relogio } from "./Relogio";

export const metadata: Metadata = { title: "Tela da equipe" };

/**
 * Tela para deixar aberta num PC/TV da empresa: o dia de cada profissional, atualizando sozinha.
 * Mostra só o primeiro nome do cliente e o serviço (nunca telefone), porque fica à vista.
 */
export default async function TelaDaEquipe() {
  const s = await exigirTela("/equipe");
  const sb = await supabaseUsuario();
  const { data: empresa } = await sb.from("empresas").select("fuso").eq("id", s.empresaId).single();
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const agora = new Date(agoraMs());
  const local = DateTime.fromJSDate(agora, { zone: fuso });
  const janela = `[${local.startOf("day").toUTC().toISO()},${local.endOf("day").toUTC().toISO()})`;

  const [profissionais, horarios, bloqueios, agendamentos] = await Promise.all([
    sb.from("profissionais").select("id, nome").eq("empresa_id", s.empresaId).eq("ativo", true).order("nome"),
    sb.from("horarios_trabalho").select("profissional_id, dia_semana, inicio, fim").eq("empresa_id", s.empresaId).eq("dia_semana", local.weekday),
    sb
      .from("bloqueios")
      .select("id, profissional_id, periodo, motivo")
      .eq("empresa_id", s.empresaId)
      .in("area", areasQueFecham("agenda"))
      .overlaps("periodo", janela),
    sb
      .from("agendamentos")
      .select("id, profissional_id, periodo, status, clientes(nome), servicos(nome)")
      .eq("empresa_id", s.empresaId)
      .neq("status", "cancelado")
      .overlaps("periodo", janela)
      .limit(500),
  ]);

  const dia = montarDiaDaEquipe({
    agora,
    fuso,
    profissionais: profissionais.data ?? [],
    horarios: horarios.data ?? [],
    bloqueios: (bloqueios.data ?? []).map((b) => ({ ...b, ...lerPeriodo(b.periodo as string) })),
    agendamentos: (agendamentos.data ?? []).map((a) => ({
      id: a.id,
      profissional_id: a.profissional_id,
      status: a.status,
      ...lerPeriodo(a.periodo as string),
      cliente: (a.clientes as unknown as { nome: string | null } | null)?.nome ?? null,
      servico: (a.servicos as unknown as { nome: string } | null)?.nome ?? "",
    })),
  });

  return (
    <main className="equipe">
      <Atualizar segundos={30} />
      <header className="equipe-topo">
        <div>
          <Marca tamanho={20} />
          <h1>{dia.saudacao}</h1>
          <p className="equipe-data">
            <span className="primeira-maiuscula">{dia.data}</span> · {s.empresaNome}
          </p>
        </div>
        <div className="equipe-resumo">
          <Relogio fuso={fuso} />
          <p>
            {dia.totalAtendimentos === 0
              ? "Nenhum atendimento marcado hoje."
              : `${dia.totalAtendimentos} atendimento${dia.totalAtendimentos > 1 ? "s" : ""} hoje · ${dia.restantes} pela frente`}
          </p>
        </div>
      </header>

      {dia.colunas.length === 0 ? (
        <section className="cartao">
          <p>Nenhum profissional ativo.</p>
          <Link href="/painel/profissionais">Cadastrar profissionais e horários</Link>
        </section>
      ) : (
        <div className="equipe-colunas">
          {dia.colunas.map((c) => (
            <Coluna key={c.id} coluna={c} />
          ))}
        </div>
      )}

      <footer className="equipe-rodape sutil">
        Atualiza sozinha a cada 30 segundos. Mostra só o primeiro nome do cliente.{" "}
        <Link href="/painel">Voltar ao painel</Link>
      </footer>
    </main>
  );
}

function Coluna({ coluna }: { coluna: ColunaDia }) {
  return (
    <section className={`equipe-coluna situacao-${coluna.situacao.tipo}`}>
      <header>
        <div className="equipe-nome">
          <span className="avatar" aria-hidden="true">
            {coluna.nome.trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <h2>{coluna.nome}</h2>
            <span className="sutil">{coluna.expediente ?? "Sem expediente hoje"}</span>
          </div>
        </div>
        <span className="equipe-situacao">{coluna.situacao.texto}</span>
      </header>

      {coluna.itens.length === 0 ? (
        <p className="equipe-vazio">{coluna.situacao.tipo === "folga" ? "Bom descanso!" : "Agenda livre hoje."}</p>
      ) : (
        <ol className="equipe-itens">
          {coluna.itens.map((i) => (
            <li
              key={i.id}
              className={`equipe-item ${i.tipo} ${i.estado}${i.concluido ? " concluido" : ""}${i.faltou ? " faltou" : ""}`}
            >
              <span className="hora">{i.horario}</span>
              <div className="equipe-item-texto">
                <strong>{i.titulo}</strong>
                {i.detalhe && <span>{i.detalhe}</span>}
              </div>
              {i.estado === "agora" && <span className="selo acao">agora</span>}
              {i.faltou && <span className="selo alerta">faltou</span>}
              {i.estado === "agora" && (
                <span className="barra" aria-hidden="true">
                  <span style={{ width: `${Math.round(i.progresso * 100)}%` }} />
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      <footer className="sutil">
        {coluna.totalAtendimentos} atendimento{coluna.totalAtendimentos === 1 ? "" : "s"}
      </footer>
    </section>
  );
}
