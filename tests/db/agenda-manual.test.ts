import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, criarCenario, type Cenario } from "./banco-de-teste";
import { ocorrencias } from "@/lib/agenda/manual";

let db: PGlite;
let a: Cenario;
let b: Cenario;

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Pet Shop A");
  b = await criarCenario(db, "Pet Shop B");
}, 60_000);

/** O que a server action faz para cada ocorrência: criar_agendamento com origem painel e sem conversa. */
async function criar(c: Cenario, inicio: Date, chave: string, cliente = c.cliente) {
  const { rows } = await db.query<{ r: { resultado: string; agendamento?: { origem: string; conversa_id: string | null } } }>(
    `select public.criar_agendamento($1, $2, $3, $4, null, $5, $6, $7, 'painel', 5000, 'pet Thor') as r`,
    [c.empresa, c.profissional, c.servico, cliente, inicio.toISOString(), new Date(inicio.getTime() + 3_600_000).toISOString(), chave],
  );
  return rows[0].r;
}

describe("agendamento pela equipe com repetição", () => {
  const datas = ocorrencias({ data: "2030-03-07", hora: "10:00", fuso: "America/Sao_Paulo", repeticao: "semanal", vezes: 4 })!;

  it("cria uma por semana, com origem painel e sem conversa", async () => {
    for (const [i, d] of datas.entries()) {
      const r = await criar(a, d, `lote1-${i}`);
      expect(r.resultado).toBe("criado");
      expect(r.agendamento?.origem).toBe("painel");
      expect(r.agendamento?.conversa_id).toBeNull();
    }
  });

  it("reenviar o mesmo formulário não duplica", async () => {
    expect((await criar(a, datas[0], "lote1-0")).resultado).toBe("existente");
  });

  it("outro formulário no mesmo horário e profissional: ocupado", async () => {
    expect((await criar(a, datas[1], "lote2-1")).resultado).toBe("conflito");
  });

  it("não aceita cliente de outra empresa", async () => {
    const r = await criar(a, new Date("2030-05-01T13:00:00Z"), "lote3-0", b.cliente);
    expect(r.resultado).toBe("invalido");
  });
});
