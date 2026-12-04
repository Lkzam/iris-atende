import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

let db: PGlite;
let a: Cenario;
let b: Cenario;

const inserir = (c: Cenario, categoria: string, prioridade: string, alerta = true) =>
  db.query(
    `insert into classificacoes (empresa_id, conversa_id, categoria, prioridade, assunto, precisa_humano, alerta, modelo, versao_prompt)
     values ($1, $2, $3, $4, $5, $6, $7, 'teste', 'v1')`,
    [c.empresa, c.conversa, categoria, prioridade, `${categoria} ${prioridade}`, alerta, alerta],
  );

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Salão A");
  b = await criarCenario(db, "Salão B");
  await inserir(a, "duvida", "baixa", false);
  await inserir(a, "financeiro", "alta");
  await inserir(a, "reclamacao", "media");
  await inserir(b, "urgencia", "alta");
}, 60_000);

const falha = (p: Promise<unknown>) => expect(p).rejects.toThrow();

describe("classificações e alertas", () => {
  it("o banco só aceita o formato combinado (categoria, prioridade, assunto)", async () => {
    await falha(inserir(a, "fofoca", "alta"));
    await falha(inserir(a, "financeiro", "urgente"));
    await falha(
      db.query(
        "insert into classificacoes (empresa_id, conversa_id, categoria, prioridade, assunto, modelo, versao_prompt) values ($1, $2, 'outro', 'baixa', '', 'x', 'v1')",
        [a.empresa, a.conversa],
      ),
    );
  });

  it("não liga a classificação da empresa A a uma conversa da empresa B", async () => {
    await falha(
      db.query(
        "insert into classificacoes (empresa_id, conversa_id, categoria, prioridade, assunto, modelo, versao_prompt) values ($1, $2, 'outro', 'baixa', 'x', 'x', 'v1')",
        [a.empresa, b.conversa],
      ),
    );
  });

  it("empresa só vê os próprios alertas, do mais urgente para o menos", async () => {
    const { rows } = await comoUsuario(db, a.usuario, () =>
      db.query<{ categoria: string; prioridade: string }>(
        "select categoria, prioridade from classificacoes where alerta and resolvido_em is null order by prioridade_peso desc, criado_em",
      ),
    );
    expect(rows.map((r) => r.categoria)).toEqual(["financeiro", "reclamacao"]);
  });

  it("painel marca como resolvido, mas não reescreve a classificação nem cria uma", async () => {
    await comoUsuario(db, a.usuario, async () => {
      await db.query("update classificacoes set resolvido_em = now(), resolvido_por = $2 where empresa_id = $1 and categoria = 'financeiro'", [
        a.empresa,
        a.usuario,
      ]);
      await falha(db.query("update classificacoes set prioridade = 'baixa' where empresa_id = $1", [a.empresa]));
      await falha(
        db.query(
          "insert into classificacoes (empresa_id, conversa_id, categoria, prioridade, assunto, modelo, versao_prompt) values ($1, $2, 'outro', 'baixa', 'x', 'x', 'v1')",
          [a.empresa, a.conversa],
        ),
      );
      // Tentar resolver alerta de outra empresa não afeta nada (RLS).
      await db.query("update classificacoes set resolvido_em = now() where empresa_id = $1", [b.empresa]);
    });
    const { rows } = await db.query<{ empresa_id: string; categoria: string; resolvido: boolean }>(
      "select empresa_id, categoria, resolvido_em is not null as resolvido from classificacoes where alerta order by categoria",
    );
    expect(rows.find((r) => r.categoria === "financeiro")?.resolvido).toBe(true);
    expect(rows.find((r) => r.empresa_id === b.empresa)?.resolvido).toBe(false);
  });
});

describe("IA fora do ar", () => {
  it("painel não mexe no contador de falhas da IA", async () => {
    await comoUsuario(db, a.usuario, () => falha(db.query("update conversas set ia_falhas = 0 where id = $1", [a.conversa])));
  });
});
