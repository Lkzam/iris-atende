// Custo estimado da IA, para a empresa saber quanto cada cliente gasta.
// Preços em US$ por milhão de tokens (tabela pública da Anthropic, dez/2026). Confira em
// https://platform.claude.com/docs/en/about-claude/pricing ao trocar de modelo ou se os preços mudarem.

export interface UsoChamada {
  modelo: string;
  entrada: number; // tokens lidos sem cache
  saida: number; // tokens escritos (inclui o raciocínio)
  cacheEscrita: number;
  cacheLeitura: number;
}

interface Preco {
  entrada: number;
  saida: number;
  cacheLeitura: number;
}

// Gravação no cache (5 min) custa 1,25x a entrada em todos os modelos.
const FATOR_CACHE_ESCRITA = 1.25;

const PRECOS: Record<string, Preco> = {
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, cacheLeitura: 0.01 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cacheLeitura: 0.1 },
  "claude-opus-5-5": { entrada: 4, saida: 20, cacheLeitura: 0.2 },
};

/** Lê o `usage` devolvido pela API (campos ausentes contam zero). */
export function lerUso(modelo: string, usage: unknown): UsoChamada {
  const u = (usage ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    modelo,
    entrada: n(u.input_tokens),
    saida: n(u.output_tokens),
    cacheEscrita: n(u.cache_creation_input_tokens),
    cacheLeitura: n(u.cache_read_input_tokens),
  };
}

/** Custo em US$; null quando o modelo não está na tabela (aí o painel mostra só os tokens). */
export function custoUsd(u: UsoChamada): number | null {
  const p = PRECOS[u.modelo.replace(/-\d{8}$/, "")];
  if (!p) return null;
  const total =
    u.entrada * p.entrada +
    u.cacheEscrita * p.entrada * FATOR_CACHE_ESCRITA +
    u.cacheLeitura * p.cacheLeitura +
    u.saida * p.saida;
  return total / 1_000_000;
}

/** Soma as chamadas de uma resposta, separando por modelo (o servidor pode trocar de modelo na recusa). */
export function somarPorModelo(chamadas: UsoChamada[]): UsoChamada[] {
  const porModelo = new Map<string, UsoChamada>();
  for (const c of chamadas) {
    const atual = porModelo.get(c.modelo) ?? { modelo: c.modelo, entrada: 0, saida: 0, cacheEscrita: 0, cacheLeitura: 0 };
    atual.entrada += c.entrada;
    atual.saida += c.saida;
    atual.cacheEscrita += c.cacheEscrita;
    atual.cacheLeitura += c.cacheLeitura;
    porModelo.set(c.modelo, atual);
  }
  return [...porModelo.values()];
}
