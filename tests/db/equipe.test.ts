import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

// Vários logins por empresa: o convite (servidor) põe a pessoa em membros como "atendente".
let db: PGlite;
let a: Cenario;
let b: Cenario;
const atendente = "00000000-0000-4000-8000-0000000000a1";

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Salão A");
  b = await criarCenario(db, "Salão B");
  await db.query("insert into auth.users (id, email) values ($1, 'recepcao@teste.dev')", [atendente]);
  await db.query("insert into membros (empresa_id, usuario_id, papel) values ($1, $2, 'atendente')", [a.empresa, atendente]);
}, 60_000);

describe("equipe (vários logins)", () => {
  it("a pessoa da equipe vê os dados da empresa dela, nunca os de outra", async () => {
    const vistos = await comoUsuario(db, atendente, async () => ({
      empresas: (await db.query<{ id: string }>("select id from empresas")).rows.map((r) => r.id),
      clientes: (await db.query<{ empresa_id: string }>("select empresa_id from clientes")).rows.map((r) => r.empresa_id),
      membros: (await db.query<{ usuario_id: string }>("select usuario_id from membros")).rows.map((r) => r.usuario_id).sort(),
    }));
    expect(vistos.empresas).toEqual([a.empresa]);
    expect(new Set(vistos.clientes)).toEqual(new Set([a.empresa]));
    expect(vistos.membros).toEqual([a.usuario, atendente].sort());
  });

  it("ninguém se coloca em outra empresa nem vira dono pelo painel (só o servidor mexe em membros)", async () => {
    await expect(
      comoUsuario(db, atendente, () => db.query("insert into membros (empresa_id, usuario_id, papel) values ($1, $2, 'dono')", [b.empresa, atendente])),
    ).rejects.toThrow();
    await comoUsuario(db, atendente, () => db.query("update membros set papel = 'dono' where usuario_id = $1", [atendente])).catch(() => null);
    await comoUsuario(db, a.usuario, () => db.query("delete from membros where usuario_id = $1", [atendente])).catch(() => null);
    const { rows } = await db.query<{ papel: string }>("select papel from membros where usuario_id = $1", [atendente]);
    expect(rows).toEqual([{ papel: "atendente" }]);
  });
});
