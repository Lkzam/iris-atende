import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

let db: PGlite;
let a: Cenario;
let b: Cenario;

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Salão A");
  b = await criarCenario(db, "Salão B");
}, 60_000);

type Resultado = { resultado: string; agendamento?: { id: string }; motivo?: string };

async function reservar(c: Cenario, inicio: string, fim: string, chave: string, cliente = c.cliente): Promise<Resultado> {
  const { rows } = await db.query<{ r: Resultado }>(
    "select public.criar_agendamento($1, $2, $3, $4, $5, $6, $7, $8) as r",
    [c.empresa, c.profissional, c.servico, cliente, c.conversa, inicio, fim, chave],
  );
  return rows[0].r;
}

describe("reserva com trava", () => {
  it("cria e recusa horário sobreposto do mesmo profissional", async () => {
    const r1 = await reservar(a, "2027-01-10T13:00:00Z", "2027-01-10T14:00:00Z", "k1");
    expect(r1.resultado).toBe("criado");
    const r2 = await reservar(a, "2027-01-10T13:30:00Z", "2027-01-10T14:30:00Z", "k2");
    expect(r2.resultado).toBe("conflito");
  });

  it("aceita horário encostado (fim de um = início do outro)", async () => {
    const r = await reservar(a, "2027-01-10T14:00:00Z", "2027-01-10T15:00:00Z", "k3");
    expect(r.resultado).toBe("criado");
  });

  it("é idempotente: repetir a mesma chave não cria outra reserva", async () => {
    const r1 = await reservar(a, "2027-01-11T13:00:00Z", "2027-01-11T14:00:00Z", "idem");
    const r2 = await reservar(a, "2027-01-11T13:00:00Z", "2027-01-11T14:00:00Z", "idem");
    expect(r1.resultado).toBe("criado");
    expect(r2.resultado).toBe("existente");
    expect(r2.agendamento?.id).toBe(r1.agendamento?.id);
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from agendamentos where chave_idempotencia = 'idem'",
    );
    expect(rows[0].n).toBe(1);
  });

  it("duas reservas simultâneas no mesmo horário: só uma ganha", async () => {
    const [x, y] = await Promise.all([
      reservar(a, "2027-01-12T13:00:00Z", "2027-01-12T14:00:00Z", "corrida-1"),
      reservar(a, "2027-01-12T13:00:00Z", "2027-01-12T14:00:00Z", "corrida-2"),
    ]);
    expect([x.resultado, y.resultado].sort()).toEqual(["conflito", "criado"]);
  });

  it("cancelado libera o horário", async () => {
    const r = await reservar(a, "2027-01-13T13:00:00Z", "2027-01-13T14:00:00Z", "k-cancela");
    const { rows } = await db.query<{ r: Resultado }>("select public.cancelar_agendamento($1, $2, $3) as r", [
      a.empresa,
      r.agendamento!.id,
      a.cliente,
    ]);
    expect(rows[0].r.resultado).toBe("cancelado");
    const r2 = await reservar(a, "2027-01-13T13:00:00Z", "2027-01-13T14:00:00Z", "k-depois");
    expect(r2.resultado).toBe("criado");
  });

  it("empresas diferentes não colidem e não misturam dados", async () => {
    const r = await reservar(b, "2027-01-10T13:00:00Z", "2027-01-10T14:00:00Z", "k1");
    expect(r.resultado).toBe("criado"); // mesmo horário e mesma chave da empresa A: tudo bem
    const misturado = await reservar(a, "2027-02-01T13:00:00Z", "2027-02-01T14:00:00Z", "mistura", b.cliente);
    expect(misturado.resultado).toBe("invalido");
  });
});

describe("remarcar e cancelar validam o dono", () => {
  it("outro cliente não consegue remarcar nem cancelar", async () => {
    const r = await reservar(a, "2027-03-01T13:00:00Z", "2027-03-01T14:00:00Z", "dono");
    const intruso = crypto.randomUUID();
    const rem = await db.query<{ r: Resultado }>(
      "select public.remarcar_agendamento($1, $2, $3, $4, $5) as r",
      [a.empresa, r.agendamento!.id, intruso, "2027-03-02T13:00:00Z", "2027-03-02T14:00:00Z"],
    );
    expect(rem.rows[0].r.resultado).toBe("nao_encontrado");
    const can = await db.query<{ r: Resultado }>("select public.cancelar_agendamento($1, $2, $3) as r", [
      b.empresa,
      r.agendamento!.id,
      null,
    ]);
    expect(can.rows[0].r.resultado).toBe("nao_encontrado");
  });

  it("remarcar respeita a trava", async () => {
    await reservar(a, "2027-03-05T13:00:00Z", "2027-03-05T14:00:00Z", "ocupado");
    const r = await reservar(a, "2027-03-05T15:00:00Z", "2027-03-05T16:00:00Z", "mover");
    const rem = await db.query<{ r: Resultado }>(
      "select public.remarcar_agendamento($1, $2, $3, $4, $5) as r",
      [a.empresa, r.agendamento!.id, a.cliente, "2027-03-05T13:30:00Z", "2027-03-05T14:30:00Z"],
    );
    expect(rem.rows[0].r.resultado).toBe("conflito");
    const ok = await db.query<{ r: Resultado }>(
      "select public.remarcar_agendamento($1, $2, $3, $4, $5) as r",
      [a.empresa, r.agendamento!.id, a.cliente, "2027-03-05T17:00:00Z", "2027-03-05T18:00:00Z"],
    );
    expect(ok.rows[0].r.resultado).toBe("remarcado");
  });
});

describe("fila", () => {
  it("só um worker pega a conversa por vez", async () => {
    const q = (sql: string) => db.query<{ ok: boolean }>(sql, [a.conversa]);
    expect((await q("select public.reivindicar_conversa($1, 60) as ok")).rows[0].ok).toBe(true);
    expect((await q("select public.reivindicar_conversa($1, 60) as ok")).rows[0].ok).toBe(false);
    await db.query("select public.liberar_conversa($1)", [a.conversa]);
    expect((await q("select public.reivindicar_conversa($1, 60) as ok")).rows[0].ok).toBe(true);
    await db.query("select public.liberar_conversa($1)", [a.conversa]);
  });

  it("deduplica mensagens pelo ID do WhatsApp", async () => {
    const inserir = () =>
      db.query(
        `insert into mensagens (empresa_id, conversa_id, canal_id, direcao, autor, texto, wa_message_id)
         values ($1, $2, $3, 'entrada', 'cliente', 'oi', 'WAMID-1') on conflict do nothing returning id`,
        [a.empresa, a.conversa, a.canal],
      );
    expect((await inserir()).rows).toHaveLength(1);
    expect((await inserir()).rows).toHaveLength(0);
  });
});

describe("isolamento no painel (RLS)", () => {
  it("dono da empresa A não vê nada da empresa B", async () => {
    await comoUsuario(db, a.usuario, async () => {
      const servicos = await db.query<{ empresa_id: string }>("select empresa_id from servicos");
      expect(servicos.rows.length).toBeGreaterThan(0);
      expect(servicos.rows.every((s) => s.empresa_id === a.empresa)).toBe(true);
      const conversasB = await db.query("select id from conversas where empresa_id = $1", [b.empresa]);
      expect(conversasB.rows).toHaveLength(0);
      const tokens = await db.query("select * from integracoes_google");
      expect(tokens.rows).toHaveLength(0);
    });
  });

  it("dono da empresa A não consegue gravar na empresa B", async () => {
    await comoUsuario(db, a.usuario, async () => {
      await expect(
        db.query("insert into servicos (empresa_id, nome, duracao_min, preco_centavos) values ($1, 'X', 30, 100)", [
          b.empresa,
        ]),
      ).rejects.toThrow();
    });
  });

  it("painel não chama as funções de agendamento direto", async () => {
    await comoUsuario(db, a.usuario, async () => {
      await expect(
        db.query("select public.criar_agendamento($1, $2, $3, $4, null, now(), now() + interval '1h', 'x')", [
          a.empresa,
          a.profissional,
          a.servico,
          a.cliente,
        ]),
      ).rejects.toThrow(/permission denied/);
    });
  });
});
