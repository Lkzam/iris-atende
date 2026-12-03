import { defineConfig } from "vitest/config";
import path from "node:path";

const raiz = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(raiz, "src"),
      // "server-only" lança erro fora do Next; nos testes vira um módulo vazio.
      "server-only": path.resolve(raiz, "tests/vazio.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
