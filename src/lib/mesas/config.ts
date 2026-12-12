import { REGRAS_MESA_PADRAO, type RegrasMesa } from "./regras";

/** Lê as regras do restaurante da linha de config_ia (colunas mesa_* e as gerais de antecedência e janela). */
export function regrasDeMesa(cfg: Record<string, unknown>): RegrasMesa {
  const num = (v: unknown, padrao: number) => (typeof v === "number" && Number.isFinite(v) ? v : padrao);
  return {
    duracaoMin: num(cfg.mesa_duracao_min, REGRAS_MESA_PADRAO.duracaoMin),
    intervaloMin: num(cfg.mesa_intervalo_min, REGRAS_MESA_PADRAO.intervaloMin),
    toleranciaMin: num(cfg.mesa_tolerancia_min, REGRAS_MESA_PADRAO.toleranciaMin),
    grupoMax: num(cfg.mesa_grupo_max, REGRAS_MESA_PADRAO.grupoMax),
    antecedenciaMinHoras: num(cfg.antecedencia_min_horas, REGRAS_MESA_PADRAO.antecedenciaMinHoras),
    janelaDias: Math.max(num(cfg.janela_dias, 30), REGRAS_MESA_PADRAO.janelaDias),
  };
}
