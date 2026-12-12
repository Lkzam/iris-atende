import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";
import { criarComChave } from "@/lib/atendimento/chave";

let db: PGlite;
let a: Cenario;
let b: Cenario;
let casalA: string; // 2 quartos casal na pousada A
let suiteA: string; // 1 suíte na pousada A
let casalB: string;

type Resultado = { resultado: string; reserva?: { id: string; status: string }; motivo?: string; noites?: string[] };

const um = async (sql: string, params: unknown[]) => (await db.query<{ id: string }>(sql, params)).rows[0].id;

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Pousada A");
  b = await criarCenario(db, "Pousada B");
  const quarto = (c: Cenario, nome: string, qtd: number, hospedes = 2) =>
    um("insert into quartos (empresa_id, nome, quantidade, hospedes_max, diaria_centavos) values ($1, $2, $3, $4, 25000) returning id", [
      c.empresa,
      nome,
      qtd,
      hospedes,
    ]);
  casalA = await quarto(a, "Casal", 2);
  suiteA = await quarto(a, "Suíte", 1, 4);
  casalB = await quarto(b, "Casal", 1);
}, 60_000);

async function reservar(
  c: Cenario,
  quarto: string,
  entrada: string,
  saida: string,
  chave: string,
  opcoes: { hospedes?: number; cliente?: string | null; status?: string; sinalPrazo?: string } = {},
): Promise<Resultado> {
  const { rows } = await db.query<{ r: Resultado }>(
    "select public.criar_reserva($1, $2, $3, $4, $5, $6, $7, $8, 'ia', $9, 50000, 0, $10) as r",
    [
      c.empresa,
      quarto,
      opcoes.cliente === undefined ? c.cliente : opcoes.cliente,
      c.conversa,
      entrada,
      saida,
      opcoes.hospedes ?? 2,
      chave,
      opcoes.status ?? "confirmada",
      opcoes.sinalPrazo ?? null,
    ],
  );
  return rows[0].r;
}

describe("capacidade por noite", () => {
  it("aceita até a quantidade de quartos e recusa o próximo", async () => {
    expect((await reservar(a, casalA, "2027-05-10", "2027-05-12", "c1")).resultado).toBe("criado");
    expect((await reservar(a, casalA, "2027-05-10", "2027-05-12", "c2")).resultado).toBe("criado");
    const terceira = await reservar(a, casalA, "2027-05-11", "2027-05-13", "c3");
    expect(terceira.resultado).toBe("lotado");
    expect(terceira.noites).toEqual(["2027-05-11"]); // a noite de 12 tem vaga (as outras saem no dia 12)
  });

  it("o dia da saída não ocupa: entra quem chega no dia em que os outros saem", async () => {
    expect((await reservar(a, casalA, "2027-05-12", "2027-05-14", "c4")).resultado).toBe("criado");
  });

  it("tipos de quarto diferentes não dividem a capacidade", async () => {
    expect((await reservar(a, suiteA, "2027-05-10", "2027-05-12", "s1")).resultado).toBe("criado");
  });

  it("recusa mais hóspedes do que o quarto comporta", async () => {
    const r = await reservar(a, casalA, "2027-06-01", "2027-06-02", "h1", { hospedes: 3 });
    expect(r.resultado).toBe("invalido");
  });

  it("recusa saída antes ou igual à entrada", async () => {
    expect((await reservar(a, casalA, "2027-06-05", "2027-06-05", "d1")).resultado).toBe("invalido");
  });

  it("é idempotente: a mesma chave devolve a mesma reserva", async () => {
    const r1 = await reservar(a, suiteA, "2027-07-01", "2027-07-03", "idem");
    const r2 = await reservar(a, suiteA, "2027-07-01", "2027-07-03", "idem");
    expect(r1.resultado).toBe("criado");
    expect(r2.resultado).toBe("existente");
    expect(r2.reserva?.id).toBe(r1.reserva?.id);
  });

  it("duas pessoas pedindo a última vaga ao mesmo tempo: só uma consegue", async () => {
    const [x, y] = await Promise.all([
      reservar(a, suiteA, "2027-08-01", "2027-08-02", "corrida-1"),
      reservar(a, suiteA, "2027-08-01", "2027-08-02", "corrida-2"),
    ]);
    expect([x.resultado, y.resultado].sort()).toEqual(["criado", "lotado"]);
  });

  it("aguardando sinal também segura a vaga", async () => {
    const r = await reservar(a, suiteA, "2027-09-01", "2027-09-03", "sinal-1", {
      status: "aguardando_sinal",
      sinalPrazo: "2099-01-01T00:00:00Z",
    });
    expect(r.reserva?.status).toBe("aguardando_sinal");
    expect((await reservar(a, suiteA, "2027-09-02", "2027-09-04", "sinal-2")).resultado).toBe("lotado");
  });

  it("reserva manual sem cliente (ex.: veio de outro site) também ocupa", async () => {
    expect((await reservar(b, casalB, "2027-05-20", "2027-05-22", "m1", { cliente: null })).resultado).toBe("criado");
    expect((await reservar(b, casalB, "2027-05-21", "2027-05-22", "m2")).resultado).toBe("lotado");
  });
});

describe("cancelar, remarcar e sinal vencido", () => {
  it("cancelar libera a vaga", async () => {
    const r = await reservar(b, casalB, "2027-10-01", "2027-10-02", "x1");
    const { rows } = await db.query<{ r: Resultado }>("select public.cancelar_reserva($1, $2, $3) as r", [b.empresa, r.reserva!.id, b.cliente]);
    expect(rows[0].r.resultado).toBe("cancelado");
    expect((await reservar(b, casalB, "2027-10-01", "2027-10-02", "x2")).resultado).toBe("criado");
  });

  it("remarcar confere a vaga sem contar a própria reserva", async () => {
    const r = await reservar(b, casalB, "2027-11-01", "2027-11-03", "rm1");
    const { rows } = await db.query<{ r: Resultado }>("select public.remarcar_reserva($1, $2, $3, $4, $5) as r", [
      b.empresa,
      r.reserva!.id,
      b.cliente,
      "2027-11-02",
      "2027-11-04",
    ]);
    expect(rows[0].r.resultado).toBe("remarcado");
  });

  it("remarcar para noite lotada é recusado", async () => {
    await reservar(b, casalB, "2027-12-10", "2027-12-11", "rm-ocupa");
    const r = await reservar(b, casalB, "2027-12-01", "2027-12-02", "rm2");
    const { rows } = await db.query<{ r: Resultado }>("select public.remarcar_reserva($1, $2, $3, $4, $5) as r", [
      b.empresa,
      r.reserva!.id,
      b.cliente,
      "2027-12-10",
      "2027-12-12",
    ]);
    expect(rows[0].r.resultado).toBe("lotado");
  });

  it("outro cliente não remarca nem cancela", async () => {
    const r = await reservar(a, casalA, "2028-01-10", "2028-01-11", "dono");
    const outro = await um("insert into clientes (empresa_id, telefone) values ($1, '5511900000001') returning id", [a.empresa]);
    const rem = await db.query<{ r: Resultado }>("select public.remarcar_reserva($1, $2, $3, $4, $5) as r", [
      a.empresa,
      r.reserva!.id,
      outro,
      "2028-01-12",
      "2028-01-13",
    ]);
    expect(rem.rows[0].r.resultado).toBe("nao_encontrado");
    const can = await db.query<{ r: Resultado }>("select public.cancelar_reserva($1, $2, $3) as r", [a.empresa, r.reserva!.id, outro]);
    expect(can.rows[0].r.resultado).toBe("nao_encontrado");
  });

  it("sinal vencido cancela e libera a vaga", async () => {
    const r = await reservar(b, casalB, "2028-02-01", "2028-02-02", "venceu", {
      status: "aguardando_sinal",
      sinalPrazo: "2020-01-01T00:00:00Z",
    });
    const { rows } = await db.query<{ id: string; status: string }>("select id, status from public.expirar_sinais(50)");
    expect(rows.map((x) => x.id)).toContain(r.reserva!.id);
    expect(rows.find((x) => x.id === r.reserva!.id)?.status).toBe("cancelada");
    expect((await reservar(b, casalB, "2028-02-01", "2028-02-02", "depois-do-sinal")).resultado).toBe("criado");
  });
});

describe("isolamento entre empresas", () => {
  it("não reserva quarto de outra empresa nem com cliente de outra empresa", async () => {
    expect((await reservar(a, casalB, "2028-03-01", "2028-03-02", "iso1")).resultado).toBe("invalido");
    expect((await reservar(a, casalA, "2028-03-01", "2028-03-02", "iso2", { cliente: b.cliente })).resultado).toBe("invalido");
  });

  it("o painel só lê as reservas da própria empresa e não escreve direto", async () => {
    const vistas = await comoUsuario(db, a.usuario, async () => {
      const { rows } = await db.query<{ empresa_id: string }>("select empresa_id from reservas");
      return rows;
    });
    expect(vistas.length).toBeGreaterThan(0);
    expect(vistas.every((r) => r.empresa_id === a.empresa)).toBe(true);
    await expect(
      comoUsuario(db, a.usuario, () => db.query("update reservas set status = 'cancelada' where empresa_id = $1", [a.empresa])),
    ).rejects.toThrow();
    await expect(
      comoUsuario(db, a.usuario, () => db.query("select public.criar_reserva($1, $2, $3, $4, '2028-04-01', '2028-04-02', 1, 'hack')", [a.empresa, casalA, a.cliente, a.conversa])),
    ).rejects.toThrow();
  });

  it("o painel vê e edita só os quartos da própria empresa", async () => {
    const vistos = await comoUsuario(db, a.usuario, async () => (await db.query<{ empresa_id: string }>("select empresa_id from quartos")).rows);
    expect(vistos.every((q) => q.empresa_id === a.empresa)).toBe(true);
    const mudou = await comoUsuario(db, a.usuario, async () =>
      (await db.query("update quartos set quantidade = 99 where id = $1", [casalB])).affectedRows,
    );
    expect(mudou).toBe(0);
  });
});

describe("lembrete antes do check-in", () => {
  it("entra na fila só reserva confirmada, com cliente, perto da entrada e não lembrada", async () => {
    await db.query("update config_ia set lembrete_horas = 48 where empresa_id = $1", [b.empresa]);
    const amanha = (await db.query<{ d: string }>("select (current_date + 1)::text as d")).rows[0].d;
    const depois = (await db.query<{ d: string }>("select (current_date + 2)::text as d")).rows[0].d;
    const r = await reservar(b, casalB, amanha, depois, "lembrete-1");
    expect(r.resultado).toBe("criado");
    const fila = async () =>
      (await db.query<{ reserva_id: string }>("select reserva_id from public.lembretes_de_reserva(50)")).rows.map((x) => x.reserva_id);

    // Acabou de reservar: não manda lembrete na mesma hora.
    expect(await fila()).not.toContain(r.reserva!.id);
    await db.query("update reservas set criado_em = now() - interval '1 day' where id = $1", [r.reserva!.id]);
    expect(await fila()).toContain(r.reserva!.id);

    await db.query("update reservas set lembrete_enviado_em = now() where id = $1", [r.reserva!.id]);
    expect(await fila()).not.toContain(r.reserva!.id);
  });
});

describe("cancelar e pedir de novo a mesma reserva na mesma conversa", () => {
  it("cria uma reserva nova em vez de devolver a cancelada", async () => {
    const pedir = () => criarComChave<Resultado>("mesma-chave", (x) => x.reserva, (chave) => reservar(a, suiteA, "2029-03-10", "2029-03-12", chave));
    const primeira = await pedir();
    expect(primeira.resultado).toBe("criado");
    // sem o ajuste, a mesma chave devolve a reserva cancelada como 'existente'
    expect((await reservar(a, suiteA, "2029-03-10", "2029-03-12", "mesma-chave")).resultado).toBe("existente");
    await db.query("select public.cancelar_reserva($1, $2, $3)", [a.empresa, primeira.reserva!.id, a.cliente]);

    const segunda = await pedir();
    expect(segunda.resultado).toBe("criado");
    expect(segunda.reserva!.id).not.toBe(primeira.reserva!.id);
    expect(segunda.reserva!.status).toBe("confirmada");

    // a mensagem repetida continua sem duplicar: devolve a reserva nova, que está valendo
    const repetida = await pedir();
    expect(repetida.resultado).toBe("existente");
    expect(repetida.reserva!.id).toBe(segunda.reserva!.id);

    // cancelou de novo e pediu de novo: outra reserva nova
    await db.query("select public.cancelar_reserva($1, $2, $3)", [a.empresa, segunda.reserva!.id, a.cliente]);
    const terceira = await pedir();
    expect(terceira.resultado).toBe("criado");
    expect([primeira.reserva!.id, segunda.reserva!.id]).not.toContain(terceira.reserva!.id);
  });
});

describe("pousada fechada (fechamento por área)", () => {
  const fechar = (c: Cenario, area: string, de: string, ate: string) =>
    db.query(
      `insert into bloqueios (empresa_id, profissional_id, periodo, area) values ($1, null, tstzrange(($2::date)::timestamp at time zone 'America/Sao_Paulo', ($3::date)::timestamp at time zone 'America/Sao_Paulo'), $4)`,
      [c.empresa, de, ate, area],
    );

  it("não reserva noite fechada; quem sai no dia fechado passa", async () => {
    await fechar(a, "quartos", "2029-05-10", "2029-05-12"); // fecha as noites 10 e 11
    const r = await reservar(a, casalA, "2029-05-09", "2029-05-11", "fech-1");
    expect(r.resultado).toBe("lotado");
    expect(r.noites).toEqual(["2029-05-10"]);
    expect((await reservar(a, casalA, "2029-05-08", "2029-05-10", "fech-2")).resultado).toBe("criado");
    expect((await reservar(a, casalA, "2029-05-12", "2029-05-13", "fech-3")).resultado).toBe("criado");
  });

  it("fechar só as mesas ou só a agenda não fecha os quartos; 'tudo' fecha", async () => {
    await fechar(a, "mesas", "2029-06-01", "2029-06-02");
    await fechar(a, "agenda", "2029-06-02", "2029-06-03");
    expect((await reservar(a, casalA, "2029-06-01", "2029-06-03", "fech-4")).resultado).toBe("criado");
    await fechar(a, "tudo", "2029-06-05", "2029-06-06");
    expect((await reservar(a, casalA, "2029-06-04", "2029-06-06", "fech-5")).noites).toEqual(["2029-06-05"]);
  });

  it("fechamento de uma empresa não fecha a outra", async () => {
    await fechar(a, "tudo", "2029-07-01", "2029-07-02");
    expect((await reservar(b, casalB, "2029-07-01", "2029-07-02", "fech-6")).resultado).toBe("criado");
  });
});
