import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

let db: PGlite;
let c: Cenario;
let bruno: string;
let polimento: string;
let n = 0;

const as = (hora: string) => `2030-03-07T${hora}:00Z`;
const um = async (sql: string, p: unknown[]) => (await db.query<{ id: string }>(sql, p)).rows[0].id;

beforeAll(async () => {
  db = await criarBanco();
}, 60_000);

beforeEach(async () => {
  c = await criarCenario(db, "Lava-jato");
  bruno = await um("insert into profissionais (empresa_id, nome) values ($1, 'Bruno') returning id", [c.empresa]);
  polimento = await um("insert into servicos (empresa_id, nome, duracao_min, preco_centavos) values ($1, 'Polimento', 60, 9000) returning id", [c.empresa]);
  await db.query(
    "insert into profissional_servicos (empresa_id, profissional_id, servico_id) values ($1, $2, $3), ($1, $4, $5), ($1, $2, $5)",
    [c.empresa, bruno, c.servico, c.profissional, polimento],
  );
});

const limite = (vagas: number | null) => db.query("update servicos set vagas_por_horario = $1 where id = $2", [vagas, c.servico]);

async function criar(inicio: string, fim: string, o: { prof?: string; servico?: string; chave?: string } = {}) {
  const { rows } = await db.query<{ r: { resultado: string; agendamento?: { id: string } } }>(
    "select public.criar_agendamento($1, $2, $3, $4, $5, $6, $7, $8) as r",
    [c.empresa, o.prof ?? c.profissional, o.servico ?? c.servico, c.cliente, c.conversa, as(inicio), as(fim), o.chave ?? `k${++n}`],
  );
  return rows[0].r;
}
const resultado = async (...a: Parameters<typeof criar>) => (await criar(...a)).resultado;

async function remarcar(id: string, inicio: string, fim: string) {
  const { rows } = await db.query<{ r: { resultado: string } }>("select public.remarcar_agendamento($1, $2, $3, $4, $5) as r", [
    c.empresa, id, c.cliente, as(inicio), as(fim),
  ]);
  return rows[0].r.resultado;
}

describe("vagas por serviço", () => {
  it("sem limite marcado continua um por vez com cada profissional", async () => {
    expect(await resultado("13:00", "14:00")).toBe("criado");
    expect(await resultado("13:30", "14:30")).toBe("conflito");
    expect(await resultado("13:00", "14:00", { prof: bruno })).toBe("criado");
  });

  it("aceita até o limite e recusa o seguinte; o horário colado continua livre", async () => {
    await limite(5);
    for (let i = 0; i < 5; i++) expect(await resultado("13:00", "14:00")).toBe("criado");
    expect(await resultado("13:00", "14:00")).toBe("conflito");
    expect(await resultado("13:30", "14:30")).toBe("conflito");
    expect(await resultado("14:00", "15:00")).toBe("criado");
  });

  it("o limite soma todos os profissionais", async () => {
    await limite(2);
    expect(await resultado("13:00", "14:00")).toBe("criado");
    expect(await resultado("13:00", "14:00", { prof: bruno })).toBe("criado");
    expect(await resultado("13:00", "14:00", { prof: bruno })).toBe("conflito");
  });

  it("conta o pico, não quantos cruzam o período", async () => {
    await limite(2);
    await criar("13:00", "13:30");
    await criar("13:30", "14:00");
    expect(await resultado("13:00", "14:00")).toBe("criado"); // nunca passa de 2 ao mesmo tempo
    expect(await resultado("13:00", "14:00")).toBe("conflito");
  });

  it("o mesmo profissional não faz dois serviços diferentes ao mesmo tempo", async () => {
    await limite(5);
    expect(await resultado("13:00", "14:00")).toBe("criado");
    expect(await resultado("13:00", "14:00", { servico: polimento })).toBe("conflito");
    expect(await resultado("13:00", "14:00", { servico: polimento, prof: bruno })).toBe("criado");
    expect(await resultado("13:00", "14:00", { prof: bruno })).toBe("conflito");
  });

  it("cancelar libera a vaga; a mesma chave não gasta outra", async () => {
    await limite(2);
    const primeiro = await criar("13:00", "14:00", { chave: "igual" });
    expect(await resultado("13:00", "14:00", { chave: "igual" })).toBe("existente");
    expect(await resultado("13:00", "14:00")).toBe("criado");
    expect(await resultado("13:00", "14:00")).toBe("conflito");
    await db.query("select public.cancelar_agendamento($1, $2, $3)", [c.empresa, primeiro.agendamento!.id, c.cliente]);
    expect(await resultado("13:00", "14:00")).toBe("criado");
  });

  it("remarcar respeita o limite e não conta o próprio agendamento", async () => {
    await limite(2);
    await criar("13:00", "14:00");
    await criar("13:00", "14:00");
    const outro = await criar("15:00", "16:00");
    expect(await remarcar(outro.agendamento!.id, "13:00", "14:00")).toBe("conflito");
    expect(await remarcar(outro.agendamento!.id, "15:30", "16:30")).toBe("remarcado");
  });

  it("diminuir ou tirar o limite mantém os marcados e recusa novos", async () => {
    await limite(3);
    for (let i = 0; i < 3; i++) await criar("13:00", "14:00");
    await limite(2);
    expect(await resultado("13:00", "14:00")).toBe("conflito");
    await limite(null);
    expect(await resultado("13:00", "14:00")).toBe("conflito");
    expect(await resultado("14:00", "15:00")).toBe("criado");
    const { rows } = await db.query("select 1 from agendamentos where empresa_id = $1 and status = 'confirmado'", [c.empresa]);
    expect(rows).toHaveLength(4);
  });

  it("marcar o limite num serviço que já tinha agendamento libera as outras vagas", async () => {
    await criar("13:00", "14:00");
    await limite(2);
    expect(await resultado("13:00", "14:00")).toBe("criado");
    expect(await resultado("13:00", "14:00")).toBe("conflito");
  });

  it("o banco só aceita limite de 2 a 100, e outra empresa não muda", async () => {
    await expect(limite(1)).rejects.toThrow();
    await expect(limite(101)).rejects.toThrow();
    const outra = await criarCenario(db, "Outra");
    await comoUsuario(db, outra.usuario, () => limite(9));
    const ler = async () => (await db.query<{ v: number | null }>("select vagas_por_horario as v from servicos where id = $1", [c.servico])).rows[0].v;
    expect(await ler()).toBeNull();
    await comoUsuario(db, c.usuario, () => limite(9));
    expect(await ler()).toBe(9);
  });
});
