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

let n = 0;
/** Agendamento direto no banco: começa daqui a `emHoras`, criado há `criadoHaHoras`. */
async function agendar(c: Cenario, emHoras: number, criadoHaHoras = 48, status = "confirmado") {
  n++;
  const { rows } = await db.query<{ id: string }>(
    `insert into agendamentos (empresa_id, profissional_id, servico_id, cliente_id, periodo, status, chave_idempotencia, criado_em)
     values ($1, $2, $3, $4,
       tstzrange(now() + make_interval(mins => $5::int), now() + make_interval(mins => $5::int + 1), '[)'),
       $6, $7, now() - make_interval(mins => $8::int))
     returning id`,
    [c.empresa, c.profissional, c.servico, c.cliente, Math.round(emHoras * 60) + n, status, `lembrete-${n}`, Math.round(criadoHaHoras * 60)],
  );
  return rows[0].id;
}

const fila = async () =>
  (await db.query<{ agendamento_id: string }>("select agendamento_id from public.lembretes_a_enviar(50)")).rows.map((r) => r.agendamento_id);

describe("lembretes (migração 0011)", () => {
  it("padrão: lembrete ligado, 24 h antes", async () => {
    const { rows } = await db.query<{ lembrete_ativo: boolean; lembrete_horas: number }>(
      "select lembrete_ativo, lembrete_horas from config_ia where empresa_id = $1",
      [a.empresa],
    );
    expect(rows[0]).toEqual({ lembrete_ativo: true, lembrete_horas: 24 });
  });

  it("entra na fila só quem tem horário entre 1 h e 24 h à frente", async () => {
    const dentro = await agendar(a, 20);
    const longe = await agendar(a, 30);
    const perto = await agendar(a, 0.5);
    const cancelado = await agendar(a, 10, 48, "cancelado");
    const f = await fila();
    expect(f).toContain(dentro);
    expect(f).not.toContain(longe);
    expect(f).not.toContain(perto);
    expect(f).not.toContain(cancelado);
  });

  it("quem acabou de agendar não recebe lembrete logo em seguida", async () => {
    const agora = await agendar(a, 20, 0.5);
    expect(await fila()).not.toContain(agora);
  });

  it("já enviado ou 3 tentativas que falharam: sai da fila", async () => {
    const enviado = await agendar(a, 15);
    const falhou = await agendar(a, 16);
    await db.query("update agendamentos set lembrete_enviado_em = now() where id = $1", [enviado]);
    await db.query("update agendamentos set lembrete_tentativas = 3 where id = $1", [falhou]);
    const f = await fila();
    expect(f).not.toContain(enviado);
    expect(f).not.toContain(falhou);
  });

  it("empresa que desligou o lembrete ou escolheu 2 h não entra com 20 h de antecedência", async () => {
    const x = await agendar(b, 20);
    await db.query("update config_ia set lembrete_ativo = false where empresa_id = $1", [b.empresa]);
    expect(await fila()).not.toContain(x);
    await db.query("update config_ia set lembrete_ativo = true, lembrete_horas = 2 where empresa_id = $1", [b.empresa]);
    expect(await fila()).not.toContain(x);
    const curto = await agendar(b, 1.5, 3);
    expect(await fila()).toContain(curto);
  });

  it("remarcou (mudou o período): zera o lembrete e a confirmação do horário antigo", async () => {
    const id = await agendar(a, 22);
    await db.query("update agendamentos set lembrete_enviado_em = now(), lembrete_tentativas = 1, cliente_confirmou_em = now() where id = $1", [id]);
    await db.query("update agendamentos set periodo = tstzrange(lower(periodo) + interval '1 day', upper(periodo) + interval '1 day', '[)') where id = $1", [id]);
    const { rows } = await db.query<{ lembrete_enviado_em: Date | null; lembrete_tentativas: number; cliente_confirmou_em: Date | null }>(
      "select lembrete_enviado_em, lembrete_tentativas, cliente_confirmou_em from agendamentos where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ lembrete_enviado_em: null, lembrete_tentativas: 0, cliente_confirmou_em: null });
  });

  it("outra mudança (ex.: status) não mexe no lembrete", async () => {
    const id = await agendar(a, 23);
    await db.query("update agendamentos set lembrete_enviado_em = now() where id = $1", [id]);
    await db.query("update agendamentos set observacao = 'x' where id = $1", [id]);
    const { rows } = await db.query<{ lembrete_enviado_em: Date | null }>("select lembrete_enviado_em from agendamentos where id = $1", [id]);
    expect(rows[0].lembrete_enviado_em).not.toBeNull();
  });

  it("painel não chama a fila de lembretes (só o servidor) e só escolhe horas permitidas", async () => {
    await expect(comoUsuario(db, a.usuario, () => fila())).rejects.toThrow();
    await expect(
      comoUsuario(db, a.usuario, () => db.query("update config_ia set lembrete_horas = 5 where empresa_id = $1", [a.empresa])),
    ).rejects.toThrow();
    await comoUsuario(db, a.usuario, () => db.query("update config_ia set lembrete_horas = 48 where empresa_id = $1", [a.empresa]));
    const { rows } = await db.query<{ lembrete_horas: number }>("select lembrete_horas from config_ia where empresa_id = $1", [a.empresa]);
    expect(rows[0].lembrete_horas).toBe(48);
  });

  it("mensagem com autor 'lembrete' é aceita na conversa", async () => {
    await db.query(
      "insert into mensagens (empresa_id, conversa_id, canal_id, direcao, autor, texto, status) values ($1, $2, $3, 'saida', 'lembrete', 'Lembrete', 'enviada')",
      [a.empresa, a.conversa, a.canal],
    );
  });

  it("canal guarda a hora da queda e se já avisou", async () => {
    await db.query("update canais set status = 'desconectado', desconectado_em = now(), queda_avisada_em = now() where id = $1", [a.canal]);
  });
});
