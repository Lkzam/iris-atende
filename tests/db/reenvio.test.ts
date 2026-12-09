import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

let db: PGlite;
let a: Cenario;

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Salão A");
}, 60_000);

const inserirResposta = (extra = "", valores = "") =>
  db.query<{ envio_tentativas: number; proximo_envio_em: string | null }>(
    `insert into mensagens (empresa_id, conversa_id, canal_id, direcao, autor, texto, status${extra})
     select empresa_id, id, canal_id, 'saida', 'ia', 'Olá!', 'pendente'${valores} from conversas where id = $1
     returning envio_tentativas, proximo_envio_em`,
    [a.conversa],
  );

describe("fila de reenvio (migração 0007)", () => {
  it("resposta nova começa fora da fila, com 0 tentativas", async () => {
    const { rows } = await inserirResposta();
    expect(rows[0]).toEqual({ envio_tentativas: 0, proximo_envio_em: null });
  });

  it("guarda tentativas e quando tentar de novo", async () => {
    const { rows } = await inserirResposta(", envio_tentativas, proximo_envio_em", ", 1, now() + interval '1 minute'");
    expect(rows[0].envio_tentativas).toBe(1);
    expect(rows[0].proximo_envio_em).not.toBeNull();
  });

  it("a migração pode rodar de novo sem erro (idempotente)", async () => {
    const sql = readFileSync(path.resolve(process.cwd(), "supabase/migrations/20261209000007_fila_de_reenvio.sql"), "utf8");
    await expect(db.exec(sql)).resolves.toBeDefined();
  });
});
