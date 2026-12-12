import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { comoUsuario, criarBanco, criarCenario, type Cenario } from "./banco-de-teste";

let db: PGlite;
let a: Cenario;
let b: Cenario;
let mesa2: string; // 2 mesas de 2 lugares no restaurante A
let mesa4: string; // 1 mesa de 4 lugares no restaurante A

type Resultado = { resultado: string; reserva?: { id: string; mesa_id: string; status: string }; motivo?: string; maximo?: number };

const um = async (sql: string, params: unknown[]) => (await db.query<{ id: string }>(sql, params)).rows[0].id;

beforeAll(async () => {
  db = await criarBanco();
  a = await criarCenario(db, "Restaurante A");
  b = await criarCenario(db, "Restaurante B");
  const mesa = (c: Cenario, nome: string, lugares: number, qtd: number) =>
    um("insert into mesas (empresa_id, nome, lugares, quantidade) values ($1, $2, $3, $4) returning id", [c.empresa, nome, lugares, qtd]);
  mesa2 = await mesa(a, "Mesa para 2", 2, 2);
  mesa4 = await mesa(a, "Mesa para 4", 4, 1);
  await mesa(b, "Mesa para 4", 4, 1);
}, 60_000);

async function reservar(
  c: Cenario,
  inicio: string,
  pessoas: number,
  chave: string,
  opcoes: { cliente?: string | null; origem?: string } = {},
): Promise<Resultado> {
  const { rows } = await db.query<{ r: Resultado }>(
    "select public.criar_reserva_mesa($1, $2, $3, $4, $5, $6, $7) as r",
    [c.empresa, opcoes.cliente === undefined ? c.cliente : opcoes.cliente, c.conversa, inicio, pessoas, chave, opcoes.origem ?? "ia"],
  );
  return rows[0].r;
}

describe("escolha da mesa e capacidade", () => {
  it("casal vai para mesa de 2; lotando as de 2, vai para a de 4; depois lota", async () => {
    const r1 = await reservar(a, "2027-06-10T19:00:00-03:00", 2, "m1");
    const r2 = await reservar(a, "2027-06-10T19:30:00-03:00", 2, "m2");
    const r3 = await reservar(a, "2027-06-10T20:00:00-03:00", 2, "m3");
    expect([r1.reserva!.mesa_id, r2.reserva!.mesa_id]).toEqual([mesa2, mesa2]);
    expect(r3.reserva!.mesa_id).toBe(mesa4); // as de 2 estão ocupadas até 21h/21h30
    expect((await reservar(a, "2027-06-10T20:00:00-03:00", 2, "m4")).resultado).toBe("lotado");
  });

  it("a mesa gira: depois das 2h a mesma mesa volta a ficar livre", async () => {
    const r = await reservar(a, "2027-06-10T21:00:00-03:00", 2, "m5"); // a 1ª reserva (19h) termina às 21h
    expect(r.resultado).toBe("criado");
    expect(r.reserva!.mesa_id).toBe(mesa2);
  });

  it("grupo de 3 nunca vai para mesa de 2", async () => {
    const r = await reservar(a, "2027-06-11T12:00:00-03:00", 3, "g3");
    expect(r.reserva!.mesa_id).toBe(mesa4);
    expect((await reservar(a, "2027-06-11T12:30:00-03:00", 3, "g3b")).resultado).toBe("lotado");
  });

  it("nenhuma mesa cabe o grupo: sem_mesa", async () => {
    await db.query("update config_ia set mesa_grupo_max = 20 where empresa_id = $1", [a.empresa]);
    expect((await reservar(a, "2027-06-12T12:00:00-03:00", 8, "g8")).resultado).toBe("sem_mesa");
    await db.query("update config_ia set mesa_grupo_max = 10 where empresa_id = $1", [a.empresa]);
  });

  it("acima do limite de grupo a IA não reserva (vai para a equipe); o painel pode", async () => {
    await db.query("update config_ia set mesa_grupo_max = 3 where empresa_id = $1", [a.empresa]);
    const ia = await reservar(a, "2027-06-12T13:00:00-03:00", 4, "grande-ia");
    expect(ia.resultado).toBe("grupo_grande");
    expect(ia.maximo).toBe(3);
    const painel = await reservar(a, "2027-06-12T13:00:00-03:00", 4, "grande-painel", { origem: "painel", cliente: null });
    expect(painel.resultado).toBe("criado");
    await db.query("update config_ia set mesa_grupo_max = 10 where empresa_id = $1", [a.empresa]);
  });

  it("restaurante fechado (bloqueio geral) não aceita reserva", async () => {
    await db.query(
      "insert into bloqueios (empresa_id, profissional_id, periodo, motivo) values ($1, null, '[2027-06-13 00:00-03, 2027-06-14 00:00-03)', 'feriado')",
      [a.empresa],
    );
    const r = await reservar(a, "2027-06-13T19:00:00-03:00", 2, "fechado");
    expect(r.resultado).toBe("invalido");
  });

  it("a duração vem da configuração", async () => {
    await db.query("update config_ia set mesa_duracao_min = 90 where empresa_id = $1", [a.empresa]);
    const r = await reservar(a, "2027-06-15T19:00:00-03:00", 2, "dur90");
    const { rows } = await db.query<{ minutos: number }>(
      "select extract(epoch from upper(periodo) - lower(periodo)) / 60 as minutos from reservas_mesa where id = $1",
      [r.reserva!.id],
    );
    expect(Number(rows[0].minutos)).toBe(90);
    await db.query("update config_ia set mesa_duracao_min = 120 where empresa_id = $1", [a.empresa]);
  });
});

describe("idempotência e corrida", () => {
  it("mesma chave devolve a mesma reserva", async () => {
    const r1 = await reservar(a, "2027-07-01T19:00:00-03:00", 2, "idem");
    const r2 = await reservar(a, "2027-07-01T19:00:00-03:00", 2, "idem");
    expect(r2.resultado).toBe("existente");
    expect(r2.reserva!.id).toBe(r1.reserva!.id);
  });

  it("várias reservas ao mesmo tempo nunca passam do total de mesas", async () => {
    const tentativas = await Promise.all(
      Array.from({ length: 6 }, (_, i) => reservar(a, "2027-07-02T20:00:00-03:00", 2, `corrida-${i}`)),
    );
    expect(tentativas.filter((t) => t.resultado === "criado")).toHaveLength(3); // 2 mesas de 2 + 1 de 4
    expect(tentativas.filter((t) => t.resultado === "lotado")).toHaveLength(3);
  });
});

describe("remarcar e cancelar", () => {
  it("cancelar libera a mesa", async () => {
    const r1 = await reservar(a, "2027-08-01T12:00:00-03:00", 4, "c1");
    expect((await reservar(a, "2027-08-01T12:00:00-03:00", 4, "c2")).resultado).toBe("lotado");
    const { rows } = await db.query<{ r: Resultado }>("select public.cancelar_reserva_mesa($1, $2, $3, 'teste') as r", [
      a.empresa,
      r1.reserva!.id,
      a.cliente,
    ]);
    expect(rows[0].r.resultado).toBe("cancelado");
    expect((await reservar(a, "2027-08-01T12:00:00-03:00", 4, "c3")).resultado).toBe("criado");
  });

  it("remarcar para horário lotado é recusado; para horário livre funciona e não conta a si mesma", async () => {
    const r = await reservar(a, "2027-08-02T12:00:00-03:00", 4, "rem1");
    await reservar(a, "2027-08-02T19:00:00-03:00", 4, "rem-ocupa");
    const remarcar = async (inicio: string) =>
      (
        await db.query<{ r: Resultado }>("select public.remarcar_reserva_mesa($1, $2, $3, $4) as r", [
          a.empresa,
          r.reserva!.id,
          a.cliente,
          inicio,
        ])
      ).rows[0].r;
    expect((await remarcar("2027-08-02T19:30:00-03:00")).resultado).toBe("lotado");
    expect((await remarcar("2027-08-02T13:00:00-03:00")).resultado).toBe("remarcado"); // cruza com ela mesma
  });

  it("outro cliente não mexe na reserva", async () => {
    const r = await reservar(a, "2027-08-03T12:00:00-03:00", 2, "dono");
    const outro = await um("insert into clientes (empresa_id, telefone) values ($1, '5511900000001') returning id", [a.empresa]);
    const { rows } = await db.query<{ r: Resultado }>("select public.cancelar_reserva_mesa($1, $2, $3) as r", [a.empresa, r.reserva!.id, outro]);
    expect(rows[0].r.resultado).toBe("nao_encontrado");
  });
});

describe("isolamento entre empresas", () => {
  it("cada restaurante conta só as próprias mesas", async () => {
    expect((await reservar(b, "2027-06-10T20:00:00-03:00", 4, "b1")).resultado).toBe("criado");
    expect((await reservar(b, "2027-06-10T20:00:00-03:00", 4, "b2")).resultado).toBe("lotado");
  });

  it("a empresa A não cancela reserva da B", async () => {
    const rb = await reservar(b, "2027-09-01T20:00:00-03:00", 2, "b3");
    const { rows } = await db.query<{ r: Resultado }>("select public.cancelar_reserva_mesa($1, $2, null) as r", [a.empresa, rb.reserva!.id]);
    expect(rows[0].r.resultado).toBe("nao_encontrado");
  });

  it("o painel só lê; não grava direto nem chama a função", async () => {
    const vistas = await comoUsuario(db, a.usuario, async () => (await db.query<{ empresa_id: string }>("select empresa_id from reservas_mesa")).rows);
    expect(vistas.length).toBeGreaterThan(0);
    expect(vistas.every((r) => r.empresa_id === a.empresa)).toBe(true);
    await expect(
      comoUsuario(db, a.usuario, () => db.query("update reservas_mesa set status = 'cancelada' where empresa_id = $1", [a.empresa])),
    ).rejects.toThrow();
    await expect(
      comoUsuario(db, a.usuario, () =>
        db.query("select public.criar_reserva_mesa($1, $2, $3, '2028-01-01T20:00:00-03:00', 2, 'hack')", [a.empresa, a.cliente, a.conversa]),
      ),
    ).rejects.toThrow();
  });

  it("o painel vê e edita só as mesas e horários da própria empresa", async () => {
    const mudou = await comoUsuario(db, a.usuario, async () =>
      (await db.query("update mesas set quantidade = 99 where empresa_id = $1", [b.empresa])).affectedRows,
    );
    expect(mudou).toBe(0);
    await comoUsuario(db, a.usuario, () =>
      db.query("insert into mesa_horarios (empresa_id, dia_semana, inicio, fim) values ($1, 5, '19:00', '22:00')", [a.empresa]),
    );
    await expect(
      comoUsuario(db, a.usuario, () =>
        db.query("insert into mesa_horarios (empresa_id, dia_semana, inicio, fim) values ($1, 5, '19:00', '22:00')", [b.empresa]),
      ),
    ).rejects.toThrow();
  });
});

describe("lembrete antes da reserva", () => {
  it("entra na fila só perto do horário e depois de um tempo da criação", async () => {
    const amanha = (await db.query<{ t: string }>("select (now() + interval '20 hours')::text as t")).rows[0].t;
    const r = await reservar(b, amanha, 2, "lembrete-mesa");
    expect(r.resultado).toBe("criado");
    const fila = async () =>
      (await db.query<{ reserva_id: string }>("select reserva_id from public.lembretes_de_mesa(50)")).rows.map((x) => x.reserva_id);
    expect(await fila()).not.toContain(r.reserva!.id);
    await db.query("update reservas_mesa set criado_em = now() - interval '1 day' where id = $1", [r.reserva!.id]);
    expect(await fila()).toContain(r.reserva!.id);
  });
});

describe("fechamento por área", () => {
  const fechar = (area: string, dia: string) =>
    db.query(
      `insert into bloqueios (empresa_id, profissional_id, periodo, area) values ($1, null, tstzrange(($2::date)::timestamp at time zone 'America/Sao_Paulo', ($2::date + 1)::timestamp at time zone 'America/Sao_Paulo'), $3)`,
      [a.empresa, dia, area],
    );

  it("pousada em recesso não fecha o restaurante; fechar as mesas fecha", async () => {
    await fechar("quartos", "2027-07-20");
    expect((await reservar(a, "2027-07-20T20:00:00-03:00", 2, "area-q")).resultado).toBe("criado");
    await fechar("mesas", "2027-07-21");
    const r = await reservar(a, "2027-07-21T20:00:00-03:00", 2, "area-m");
    expect(r.resultado).toBe("invalido");
    expect(r.motivo).toContain("fechado");
    await fechar("agenda", "2027-07-22");
    expect((await reservar(a, "2027-07-22T20:00:00-03:00", 2, "area-a")).resultado).toBe("criado");
  });

  it("folga de profissional vira sempre 'agenda' e não fecha o restaurante", async () => {
    const { rows } = await db.query<{ area: string }>(
      "insert into bloqueios (empresa_id, profissional_id, periodo, area) values ($1, $2, '[2027-08-01 00:00-03, 2027-08-02 00:00-03)', 'mesas') returning area",
      [a.empresa, a.profissional],
    );
    expect(rows[0].area).toBe("agenda");
    expect((await reservar(a, "2027-08-01T20:00:00-03:00", 2, "area-prof")).resultado).toBe("criado");
  });
});
