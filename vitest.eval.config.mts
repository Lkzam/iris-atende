import { defineConfig } from "vitest/config";
import path from "node:path";

const raiz = import.meta.dirname;

// Avaliação com a IA de verdade (custa centavos e precisa de ANTHROPIC_API_KEY): fica fora do `npm test`.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(raiz, "src"), "server-only": path.resolve(raiz, "tests/vazio.ts") } },
  test: { environment: "node", include: ["evals/**/*.eval.ts"], testTimeout: 600_000 },
});
