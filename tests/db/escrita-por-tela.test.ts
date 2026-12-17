import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

// Migração 0017: a RLS segue os grupos de telas (membros.telas), não só a empresa.
// Quem só tem a Agenda não apaga cadastros nem lê as conversas, mesmo chamando a API direto.
let db: PGlite;
let a: Cenario;
const soAgenda = "00000000-0000-4000-8000-0000000000b1";
const cadastros = "00000000-0000-4000-8000-0000000000b2";
const todas = "00000000-0000-4000-8000-0000000000b3";

const contar = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(sql, params)).rows[0].n);

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Salão A");
  for (const [id, telas] of [
    [soAgenda, ["agenda"]],
    [cadastros, ["cadastros"]],
    [todas, null],
  ] as const) {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id.slice(-2)}@teste.dev`]);
    await db.query("insert into membros (empresa_id, usuario_id, papel, telas) values ($1, $2, 'atendente', $3)", [
      a.empresa,
      id,
      telas,
    ]);
  }
  await db.query("insert into mensagens (empresa_id, conversa_id, canal_id, direcao, autor, texto) values ($1, $2, $3, 'entrada', 'cliente', 'oi')", [
    a.empresa,
    a.conversa,
    a.canal,
  ]);
}, 60_000);

describe("escrita por tela (RLS)", () => {
  it("só a agenda: lê os cadastros, mas não apaga nem muda serviço, profissional ou cliente", async () => {
    const lidos = await comoUsuario(db, soAgenda, () => contar("select count(*) as n from servicos"));
    expect(lidos).toBe(1);
    await comoUsuario(db, soAgenda, async () => {
      await db.query("delete from servicos where id = $1", [a.servico]);
      await db.query("update profissionais set nome = 'X' where id = $1", [a.profissional]);
      await db.query("delete from clientes where id = $1", [a.cliente]);
    }).catch(() => null);
    expect(await contar("select count(*) as n from servicos where id = $1", [a.servico])).toBe(1);
    expect(await contar("select count(*) as n from profissionais where id = $1 and nome = 'Ana'", [a.profissional])).toBe(1);
    expect(await contar("select count(*) as n from clientes where id = $1", [a.cliente])).toBe(1);
    await expect(
      comoUsuario(db, soAgenda, () => db.query("insert into servicos (empresa_id, nome, duracao_min, preco_centavos) values ($1, 'Invasor', 30, 3000)", [a.empresa])),
    ).rejects.toThrow();
  });

  it("só a agenda: não lê o texto das conversas, não assume conversa nem mexe na IA ou na empresa", async () => {
    const msgs = await comoUsuario(db, soAgenda, () => contar("select count(*) as n from mensagens"));
    expect(msgs).toBe(0);
    await comoUsuario(db, soAgenda, async () => {
      await db.query("update conversas set modo = 'humano' where id = $1", [a.conversa]);
      await db.query("update config_ia set ia_ativa = false where empresa_id = $1", [a.empresa]);
      await db.query("update empresas set nome = 'Trocado' where id = $1", [a.empresa]);
    }).catch(() => null);
    expect(await contar("select count(*) as n from conversas where id = $1 and modo = 'humano'", [a.conversa])).toBe(0);
    expect(await contar("select count(*) as n from empresas where id = $1 and nome = 'Trocado'", [a.empresa])).toBe(0);
  });

  it("só a agenda: pode corrigir o nome do cliente (atendimento)", async () => {
    await comoUsuario(db, soAgenda, () => db.query("update clientes set nome = 'Fulano da Silva' where id = $1", [a.cliente]));
    expect(await contar("select count(*) as n from clientes where id = $1 and nome = 'Fulano da Silva'", [a.cliente])).toBe(1);
  });

  it("com cadastros: cria e muda serviço; apagar cliente continua só do dono", async () => {
    await comoUsuario(db, cadastros, async () => {
      await db.query("insert into servicos (empresa_id, nome, duracao_min, preco_centavos) values ($1, 'Barba', 30, 3000)", [a.empresa]);
      await db.query("update profissionais set nome = 'Ana Maria' where id = $1", [a.profissional]);
      await db.query("delete from clientes where id = $1", [a.cliente]);
    });
    expect(await contar("select count(*) as n from servicos where empresa_id = $1 and nome = 'Barba'", [a.empresa])).toBe(1);
    expect(await contar("select count(*) as n from profissionais where nome = 'Ana Maria'")).toBe(1);
    expect(await contar("select count(*) as n from clientes where id = $1", [a.cliente])).toBe(1);
  });

  it("convidado com todas as telas e o dono continuam podendo tudo", async () => {
    expect(await comoUsuario(db, todas, () => contar("select count(*) as n from mensagens"))).toBe(1);
    expect(await comoUsuario(db, a.usuario, () => contar("select count(*) as n from mensagens"))).toBe(1);
    await comoUsuario(db, a.usuario, () => db.query("update conversas set modo = 'humano' where id = $1", [a.conversa]));
    expect(await contar("select count(*) as n from conversas where id = $1 and modo = 'humano'", [a.conversa])).toBe(1);
    await comoUsuario(db, todas, () => db.query("update servicos set nome = 'Barba e bigode' where nome = 'Barba'"));
    expect(await contar("select count(*) as n from servicos where nome = 'Barba e bigode'")).toBe(1);
  });
});
