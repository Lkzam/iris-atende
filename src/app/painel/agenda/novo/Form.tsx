"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { criarAgendamentoManual, type EstadoNovo, type ResultadoOcorrencia } from "./acoes";
import { MAXIMO_VEZES, REPETICOES, type Repeticao } from "@/lib/agenda/manual";

const TEXTO: Record<ResultadoOcorrencia["situacao"], { selo: string; texto: string }> = {
  criado: { selo: "ok", texto: "Agendado" },
  ja_criado: { selo: "", texto: "Já estava agendado" },
  ocupado: { selo: "erro", texto: "Horário ocupado ou sem vaga" },
  passou: { selo: "alerta", texto: "Data já passou" },
  erro: { selo: "erro", texto: "Não deu" },
};

export function FormNovoAgendamento(p: {
  servicos: { id: string; nome: string; duracao_min: number; vagas_por_horario: number | null }[];
  profissionais: { id: string; nome: string }[];
  vinculos: [string, string][];
  hoje: string;
  lote: string;
}) {
  const [estado, acao, pendente] = useActionState<EstadoNovo, FormData>(criarAgendamentoManual, {});
  const [servico, setServico] = useState(p.servicos[0]?.id ?? "");
  const [repeticao, setRepeticao] = useState<Repeticao>("nao");
  const fazem = new Set(p.vinculos.filter(([, s]) => s === servico).map(([prof]) => prof));
  const profs = p.profissionais.filter((x) => fazem.has(x.id));
  const criados = estado.resultados?.filter((r) => r.situacao === "criado").length ?? 0;

  return (
    <form action={acao}>
      <input type="hidden" name="lote" value={p.lote} />
      {estado.erro && <div className="aviso erro">{estado.erro}</div>}
      {estado.resultados && (
        <div className={`aviso ${criados > 0 ? "ok" : "erro"}`}>
          <strong>
            {criados === 0 ? "Nenhum horário foi agendado." : criados === 1 ? "1 horário agendado." : `${criados} horários agendados.`}
          </strong>{" "}
          {criados > 0 && <Link href="/painel/agenda">Ver na agenda</Link>}
          <ul className="lista-resultado">
            {estado.resultados.map((r) => (
              <li key={r.quando}>
                <span className={`selo ${TEXTO[r.situacao].selo}`}>{TEXTO[r.situacao].texto}</span> {r.quando}
                {r.motivo ? ` (${r.motivo})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="linha">
        <div>
          <label htmlFor="telefone">WhatsApp do cliente</label>
          <input id="telefone" name="telefone" inputMode="tel" placeholder="(11) 98765-4321" autoComplete="off" required />
        </div>
        <div>
          <label htmlFor="nome">Nome do cliente</label>
          <input id="nome" name="nome" placeholder="Camila" autoComplete="off" />
        </div>
      </div>

      <div className="linha">
        <div>
          <label htmlFor="servico">Serviço</label>
          <select id="servico" name="servico" value={servico} onChange={(e) => setServico(e.target.value)} required>
            {p.servicos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome} ({s.duracao_min} min{s.vagas_por_horario ? `, até ${s.vagas_por_horario} no mesmo horário` : ""})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="profissional">Profissional</label>
          <select id="profissional" name="profissional" key={servico} required disabled={profs.length === 0}>
            {profs.length === 0 ? (
              <option value="">Ninguém faz esse serviço</option>
            ) : (
              profs.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      <div className="linha">
        <div>
          <label htmlFor="data">Data</label>
          <input id="data" name="data" type="date" min={p.hoje} defaultValue={p.hoje} required />
        </div>
        <div>
          <label htmlFor="hora">Horário</label>
          <input id="hora" name="hora" type="time" step={300} required />
        </div>
      </div>

      <div className="linha">
        <div>
          <label htmlFor="repeticao">Repetir</label>
          <select id="repeticao" name="repeticao" value={repeticao} onChange={(e) => setRepeticao(e.target.value as Repeticao)}>
            {Object.entries(REPETICOES).map(([v, r]) => (
              <option key={v} value={v}>
                {r.rotulo}
              </option>
            ))}
          </select>
        </div>
        {repeticao !== "nao" && (
          <div>
            <label htmlFor="vezes">Quantas vezes (contando a primeira)</label>
            <input id="vezes" name="vezes" type="number" min={2} max={MAXIMO_VEZES} defaultValue={8} required />
          </div>
        )}
      </div>

      <label htmlFor="observacao">Observação (opcional)</label>
      <input id="observacao" name="observacao" maxLength={300} placeholder="Ex.: pet Thor, banho e tosa; cliente prefere a Ju" />

      <p className="sutil" style={{ marginTop: 12 }}>
        Horários ocupados ficam de fora e aparecem na lista depois de salvar. A empresa não recebe aviso no WhatsApp por
        esses agendamentos (foi a equipe que marcou).
      </p>
      <button type="submit" className="destaque" disabled={pendente || profs.length === 0}>
        {pendente ? "Agendando..." : repeticao === "nao" ? "Agendar" : "Agendar todos"}
      </button>
    </form>
  );
}
