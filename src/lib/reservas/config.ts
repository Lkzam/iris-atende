import { REGRAS_PADRAO, type RegrasHospedagem } from "./regras";

/** Lê as regras da hospedagem da linha de config_ia (colunas reserva_*). */
export function regrasDeHospedagem(cfg: Record<string, unknown>): RegrasHospedagem {
  const hora = (v: unknown, padrao: string) => (typeof v === "string" && /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : padrao);
  const num = (v: unknown, padrao: number) => (typeof v === "number" && Number.isFinite(v) ? v : padrao);
  return {
    checkin: hora(cfg.reserva_checkin, REGRAS_PADRAO.checkin),
    checkout: hora(cfg.reserva_checkout, REGRAS_PADRAO.checkout),
    minNoites: num(cfg.reserva_min_noites, REGRAS_PADRAO.minNoites),
    maxNoites: num(cfg.reserva_max_noites, REGRAS_PADRAO.maxNoites),
    sinalPct: num(cfg.reserva_sinal_pct, REGRAS_PADRAO.sinalPct),
    sinalPrazoHoras: num(cfg.reserva_sinal_prazo_horas, REGRAS_PADRAO.sinalPrazoHoras),
    // Hospedagem costuma reservar com mais antecedência que um salão: pelo menos 180 dias.
    janelaDias: Math.max(num(cfg.janela_dias, 30), REGRAS_PADRAO.janelaDias),
  };
}
