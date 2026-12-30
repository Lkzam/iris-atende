import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { DateTime } from "luxon";
import { exigirTela, supabaseUsuario } from "@/lib/supabase/servidor";
import { agoraMs } from "@/lib/tempo";
import { FormNovoAgendamento } from "./Form";

export const metadata: Metadata = { title: "Novo agendamento" };

export default async function NovoAgendamento() {
  const s = await exigirTela("/painel/agenda");
  const sb = await supabaseUsuario();
  const [{ data: servicos }, { data: profissionais }, { data: vinculos }, { data: empresa }] = await Promise.all([
    sb.from("servicos").select("id, nome, duracao_min, vagas_por_horario").eq("empresa_id", s.empresaId).eq("ativo", true).order("nome"),
    sb.from("profissionais").select("id, nome").eq("empresa_id", s.empresaId).eq("ativo", true).order("nome"),
    sb.from("profissional_servicos").select("profissional_id, servico_id").eq("empresa_id", s.empresaId),
    sb.from("empresas").select("fuso").eq("id", s.empresaId).single(),
  ]);
  const fuso = empresa?.fuso ?? "America/Sao_Paulo";
  const hoje = DateTime.fromMillis(agoraMs(), { zone: fuso }).toISODate()!;

  return (
    <>
      <div className="cabecalho">
        <p className="sutil">
          <Link href="/painel/agenda">← Agenda</Link>
        </p>
        <h1>Novo agendamento</h1>
        <p className="sutil">
          Para o cliente que ligou, apareceu no balcão ou que já estava na sua agenda antiga. O horário é conferido como
          os da IA: se estiver ocupado, não entra. O cliente recebe o lembrete normalmente.
        </p>
      </div>
      {(servicos ?? []).length === 0 || (profissionais ?? []).length === 0 ? (
        <section className="cartao">
          <p>
            Cadastre pelo menos um <Link href="/painel/servicos">serviço</Link> e um{" "}
            <Link href="/painel/profissionais">profissional</Link> antes.
          </p>
        </section>
      ) : (
        <section className="cartao">
          <FormNovoAgendamento
            servicos={servicos ?? []}
            profissionais={profissionais ?? []}
            vinculos={(vinculos ?? []).map((v) => [v.profissional_id, v.servico_id] as [string, string])}
            hoje={hoje}
            lote={randomUUID()}
          />
        </section>
      )}
    </>
  );
}
