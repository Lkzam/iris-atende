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

const assinatura = async (empresa: string) =>
  (
    await db.query<{ teste_ate: Date; pago_ate: Date | null; valor_mensal_centavos: number }>(
      "select teste_ate, pago_ate, valor_mensal_centavos from assinaturas where empresa_id = $1",
      [empresa],
    )
  ).rows[0];

const pagar = (empresa: string, id: string, dias = 30) =>
  db.query<{ v: Date | null }>("select public.registrar_pagamento($1, $2, 9900, now(), $3) as v", [empresa, id, dias]);

describe("assinaturas (migração 0008)", () => {
  it("empresa nova nasce com teste grátis de 7 dias e o preço da configuração", async () => {
    const s = await assinatura(a.empresa);
    const dias = (new Date(s.teste_ate).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThan(7.1);
    expect(s.pago_ate).toBeNull();
    // Sem escolha ainda, a empresa nasce no plano completo (0016); o cadastro troca logo em seguida.
    expect(s.valor_mensal_centavos).toBe(19900);
  });

  it("definir_plano troca o plano e o valor juntos (só o servidor)", async () => {
    const r = await db.query<{ v: number }>("select public.definir_plano($1, 'servicos') as v", [b.empresa]);
    expect(r.rows[0].v).toBe(9900);
    expect((await assinatura(b.empresa)).valor_mensal_centavos).toBe(9900);
    const e = await db.query<{ plano: string }>("select plano from empresas where id = $1", [b.empresa]);
    expect(e.rows[0].plano).toBe("servicos");
    await db.query("select public.definir_plano($1, 'completo')", [b.empresa]);
    expect((await assinatura(b.empresa)).valor_mensal_centavos).toBe(19900);
    await expect(db.query("select public.definir_plano($1, 'vip')", [b.empresa])).rejects.toThrow(/plano_invalido/);
    // O dono não troca o plano direto na tabela (o grant de update de empresas é só de colunas fixas).
    await expect(comoUsuario(db, b.usuario, () => db.query("update empresas set plano = 'reservas' where id = $1", [b.empresa]))).rejects.toThrow();
    await expect(comoUsuario(db, b.usuario, () => db.query("select public.definir_plano($1, 'reservas')", [b.empresa]))).rejects.toThrow();
  });

  it("pagamento soma 30 dias a partir do fim do teste (quem paga adiantado não perde dias)", async () => {
    const antes = await assinatura(a.empresa);
    const { rows } = await pagar(a.empresa, "pay_1");
    const esperado = new Date(antes.teste_ate).getTime() + 30 * 86_400_000;
    expect(Math.abs(new Date(rows[0].v!).getTime() - esperado)).toBeLessThan(5_000);
  });

  it("o mesmo pagamento duas vezes (webhook repetido) não libera de novo", async () => {
    const antes = await assinatura(a.empresa);
    const { rows } = await pagar(a.empresa, "pay_1");
    expect(rows[0].v).toBeNull();
    expect((await assinatura(a.empresa)).pago_ate).toEqual(antes.pago_ate);
    const { rows: n } = await db.query<{ n: number }>("select count(*)::int as n from pagamentos where asaas_payment_id = 'pay_1'");
    expect(n[0].n).toBe(1);
  });

  it("segundo pagamento soma a partir da validade atual", async () => {
    const antes = await assinatura(a.empresa);
    const { rows } = await pagar(a.empresa, "pay_2");
    expect(new Date(rows[0].v!).getTime() - new Date(antes.pago_ate!).getTime()).toBe(30 * 86_400_000);
  });

  it("cada empresa só vê a própria assinatura e os próprios pagamentos", async () => {
    const vistas = await comoUsuario(db, a.usuario, async () => ({
      assinaturas: (await db.query<{ empresa_id: string }>("select empresa_id from assinaturas")).rows.map((r) => r.empresa_id),
      pagamentos: (await db.query("select id from pagamentos")).rows.length,
    }));
    expect(vistas.assinaturas).toEqual([a.empresa]);
    expect(vistas.pagamentos).toBe(2);
    const deB = await comoUsuario(db, b.usuario, async () => (await db.query("select id from pagamentos")).rows.length);
    expect(deB).toBe(0);
  });

  it("o cliente NÃO consegue estender a própria validade nem se registrar um pagamento", async () => {
    await expect(
      comoUsuario(db, b.usuario, () => db.query("update assinaturas set pago_ate = now() + interval '10 years' where empresa_id = $1", [b.empresa])),
    ).rejects.toThrow();
    await expect(comoUsuario(db, b.usuario, () => pagar(b.empresa, "pay_falso"))).rejects.toThrow();
    await expect(comoUsuario(db, b.usuario, () => db.query("update cobranca_config set valor_mensal_centavos = 500"))).rejects.toThrow();
    expect((await assinatura(b.empresa)).pago_ate).toBeNull();
  });

  it("dias inválidos são recusados", async () => {
    await expect(pagar(b.empresa, "pay_x", 0)).rejects.toThrow();
  });
});

describe("teto de IA (migração 0009)", () => {
  const gastar = (empresa: string, usd: number, quando = "now()") =>
    db.query(
      `insert into uso_ia (empresa_id, resposta_id, modelo, custo_usd, criado_em) values ($1, gen_random_uuid(), 'claude-haiku-5-5', $2, ${quando})`,
      [empresa, usd],
    );
  const gasto = async (empresa: string) =>
    Number((await db.query<{ g: string }>("select public.gasto_ia_do_mes($1) as g", [empresa])).rows[0].g);

  it("padrão de US$ 12 e soma só o mês corrente", async () => {
    const { rows } = await db.query<{ t: string }>("select teto_ia_usd_mes as t from cobranca_config");
    expect(Number(rows[0].t)).toBe(12);
    await gastar(b.empresa, 1.5);
    await gastar(b.empresa, 2.25);
    await gastar(b.empresa, 50, "now() - interval '40 days'"); // mês passado não conta
    expect(await gasto(b.empresa)).toBeCloseTo(3.75);
    expect(await gasto(a.empresa)).toBe(0);
  });

  it("o cliente não chama a função nem muda o próprio teto", async () => {
    await expect(comoUsuario(db, b.usuario, () => gasto(b.empresa))).rejects.toThrow();
    await expect(
      comoUsuario(db, b.usuario, () => db.query("update assinaturas set teto_ia_usd_mes = 9999 where empresa_id = $1", [b.empresa])),
    ).rejects.toThrow();
  });
});

describe("pix conferido (migração 0010)", () => {
  it("o cliente do painel lê, mas só o servidor grava a conferência", async () => {
    const { rows } = await db.query<{ c: string }>(
      "select count(*) as c from information_schema.columns where table_name = 'agendamentos' and column_name in ('pagamento_confirmado_em','pagamento_confirmado_por')",
    );
    expect(Number(rows[0].c)).toBe(2);
    await expect(
      comoUsuario(db, b.usuario, () => db.query("update agendamentos set pagamento_confirmado_em = now() where empresa_id = $1", [b.empresa])),
    ).resolves.toBeDefined(); // sem política de update: não falha, mas não muda nada
    const r = await db.query<{ c: string }>("select count(*) as c from agendamentos where pagamento_confirmado_em is not null");
    expect(Number(r.rows[0].c)).toBe(0);
  });
});
