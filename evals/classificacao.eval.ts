// Avaliação do classificador com a IA de verdade: `npm run eval`.
// Lê ANTHROPIC_API_KEY do .env.local (nunca vai para o git). Modelo: EVAL_MODEL, senão ANTHROPIC_MODEL, senão Haiku 5.5.
// Grava a rodada em evals/resultados/ e compara com a anterior: troque o prompt (suba VERSAO_CLASSIFICADOR) ou o modelo
// e veja nos números se melhorou.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { classificarMensagem, VERSAO_CLASSIFICADOR } from "@/lib/agente/classificador";
import { custoUsd, somarPorModelo, type UsoChamada } from "@/lib/agente/custos";
import { resumoDoErro } from "@/lib/atendimento/resiliencia";
import { avaliar, relatorioMarkdown, type CasoAvaliado, type Rodada, type Rotulo } from "@/lib/avaliacao/metricas";

const pasta = path.resolve(import.meta.dirname);
const resultados = path.join(pasta, "resultados");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

interface Caso {
  id: string;
  mensagens: string[];
  ultimaResposta?: string;
  esperado: Rotulo;
}

const temChave = Boolean(process.env.ANTHROPIC_API_KEY);

it.skipIf(!temChave)("classificador contra 50 mensagens rotuladas à mão", async () => {
  const { casos } = JSON.parse(readFileSync(path.join(pasta, "classificacao", "casos.json"), "utf8")) as { casos: Caso[] };
  const modelo = process.env.EVAL_MODEL || process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
  const cliente = new Anthropic({ maxRetries: 3 });
  const usos: UsoChamada[] = [];
  const inicio = Date.now();

  // 5 por vez: rápido sem estourar limite de requisições.
  const avaliados: CasoAvaliado[] = new Array(casos.length);
  let proximo = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (proximo < casos.length) {
        const i = proximo++;
        const c = casos[i];
        try {
          const r = await classificarMensagem({ cliente, modelo, mensagens: c.mensagens, ultimaResposta: c.ultimaResposta });
          usos.push(r.uso);
          const { categoria, prioridade, precisa_humano } = r.classificacao;
          avaliados[i] = { id: c.id, esperado: c.esperado, obtido: { categoria, prioridade, precisa_humano } };
        } catch (e) {
          avaliados[i] = { id: c.id, esperado: c.esperado, obtido: null, falha: resumoDoErro(e) };
        }
      }
    }),
  );

  const custos = somarPorModelo(usos).map(custoUsd);
  const rodada: Rodada = {
    quando: new Date().toISOString(),
    modelo,
    versaoPrompt: VERSAO_CLASSIFICADOR,
    custoUsd: custos.some((c) => c === null) ? null : custos.reduce<number>((s, c) => s + (c ?? 0), 0),
    duracaoMs: Date.now() - inicio,
    resultado: avaliar(avaliados),
  };

  const anteriores = readdirSync(resultados).filter((f) => f.endsWith(".json")).sort();
  const anterior = anteriores.length
    ? (JSON.parse(readFileSync(path.join(resultados, anteriores.at(-1)!), "utf8")) as Rodada)
    : undefined;
  const nome = `${rodada.quando.slice(0, 19).replace(/[:T]/g, "-")}_${modelo}_${VERSAO_CLASSIFICADOR}`;
  writeFileSync(path.join(resultados, `${nome}.json`), JSON.stringify(rodada, null, 2) + "\n");
  const md = relatorioMarkdown(rodada, anterior);
  writeFileSync(path.join(resultados, "ULTIMA.md"), md);
  console.log(md);

  // Piso mínimo para o CI acusar regressão grosseira. Os números de verdade ficam no relatório.
  expect(rodada.resultado.falhas).toBeLessThanOrEqual(2);
  expect(rodada.resultado.alerta.revocacao).toBeGreaterThanOrEqual(0.8);
});

it.skipIf(temChave)("sem ANTHROPIC_API_KEY no .env.local: avaliação pulada", () => {
  console.warn("Defina ANTHROPIC_API_KEY no .env.local para rodar a avaliação com a IA de verdade.");
});
