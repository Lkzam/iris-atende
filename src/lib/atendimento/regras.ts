import type { ConfigIa } from "@/lib/agente/tipos";

/** Regra de fluxo da empresa para remarcar/cancelar pela IA. null = pode; texto = motivo para o agente. */
export function bloqueioDeAlteracao(
  cfg: Pick<ConfigIa, "iaPodeRemarcar" | "iaPodeCancelar" | "antecedenciaAlteracaoHoras">,
  acao: "remarcar" | "cancelar",
  inicioAtual: Date,
  agora: Date = new Date(),
): string | null {
  const permitido = acao === "remarcar" ? cfg.iaPodeRemarcar : cfg.iaPodeCancelar;
  if (!permitido) {
    return `A empresa prefere que a equipe faça o pedido de ${acao === "remarcar" ? "remarcação" : "cancelamento"}. Use chamar_atendente e avise o cliente.`;
  }
  const horas = cfg.antecedenciaAlteracaoHoras;
  if (horas > 0 && inicioAtual.getTime() - agora.getTime() < horas * 3_600_000) {
    return `Pela regra da empresa, só dá para ${acao} pela assistente até ${horas}h antes. Use chamar_atendente para a equipe resolver.`;
  }
  return null;
}

/** Com "pedir nome" ligado, o agendamento exige o nome informado pelo cliente. */
export function faltaNome(cfg: Pick<ConfigIa, "pedirNome">, nome: string | null | undefined): boolean {
  return cfg.pedirNome && !nome?.trim();
}
