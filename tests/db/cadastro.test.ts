import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

// Um login = uma empresa: clique duplo em "Criar empresa" não pode criar a segunda (caso real de 11/12/2026).
let db: PGlite;
let a: Cenario;
const novo = "00000000-0000-4000-8000-0000000000c1";

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Salão A");
  await db.query("insert into auth.users (id, email) values ($1, 'novo@teste.dev')", [novo]);
}, 60_000);

const empresasDe = async (usuario: string) =>
  (await db.query<{ n: number }>("select count(*)::int as n from membros where usuario_id = $1", [usuario])).rows[0].n;

describe("cadastro da empresa", () => {
  it("o segundo pedido do mesmo login é recusado e não cria outra empresa", async () => {
    const criar = () => comoUsuario(db, novo, () => db.query("select public.criar_empresa('Salão do Novo', 'salao')"));
    await criar();
    await expect(criar()).rejects.toThrow(/empresa_ja_existe/);
    expect(await empresasDe(novo)).toBe(1);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from empresas where nome = 'Salão do Novo'");
    expect(rows[0].n).toBe(1);
  });

  it("quem já é dono de uma empresa não cria outra", async () => {
    await expect(comoUsuario(db, a.usuario, () => db.query("select public.criar_empresa('Outra', 'salao')"))).rejects.toThrow(
      /empresa_ja_existe/,
    );
    expect(await empresasDe(a.usuario)).toBe(1);
  });
});
