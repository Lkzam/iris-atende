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

const falha = (p: Promise<unknown>) => expect(p).rejects.toThrow();

describe("chaves compostas: nada aponta para outra empresa", () => {
  it("conversa da empresa A não pode usar o canal da empresa B", async () => {
    await falha(db.query("insert into conversas (empresa_id, canal_id, cliente_id) values ($1, $2, $3)", [a.empresa, b.canal, a.cliente]));
  });

  it("mensagem não pode ligar empresa A à conversa da empresa B", async () => {
    await falha(
      db.query(
        "insert into mensagens (empresa_id, conversa_id, canal_id, direcao, autor, texto) values ($1, $2, $3, 'entrada', 'cliente', 'x')",
        [a.empresa, b.conversa, a.canal],
      ),
    );
  });

  it("folga da empresa A não pode citar profissional da empresa B", async () => {
    await falha(
      db.query("insert into bloqueios (empresa_id, profissional_id, periodo) values ($1, $2, '[2027-01-01,2027-01-02)')", [
        a.empresa,
        b.profissional,
      ]),
    );
  });

  it("agendamento não mistura serviço/profissional de outra empresa", async () => {
    const { rows } = await db.query<{ r: { resultado: string } }>(
      "select public.criar_agendamento($1, $2, $3, $4, $5, '2027-02-01T13:00Z', '2027-02-01T14:00Z', 'x-emp') as r",
      [a.empresa, b.profissional, a.servico, a.cliente, a.conversa],
    );
    expect(rows[0].r.resultado).toBe("invalido");
  });
});

describe("painel só mexe nas colunas permitidas", () => {
  it("não troca o canal de uma conversa", async () => {
    await comoUsuario(db, a.usuario, () =>
      falha(db.query("update conversas set canal_id = $1 where id = $2", [a.canal, a.conversa])),
    );
  });

  it("não mexe na trava do worker", async () => {
    await comoUsuario(db, a.usuario, () =>
      falha(db.query("update conversas set processando_ate = now() where id = $1", [a.conversa])),
    );
  });

  it("pode assumir e devolver a conversa", async () => {
    await comoUsuario(db, a.usuario, () => db.query("update conversas set modo = 'humano' where id = $1", [a.conversa]));
    const { rows } = await db.query<{ modo: string }>("select modo from conversas where id = $1", [a.conversa]);
    expect(rows[0].modo).toBe("humano");
  });

  it("edita as opções de fluxo da IA, mas não cria config para outra empresa", async () => {
    await comoUsuario(db, a.usuario, async () => {
      await db.query("update config_ia set ia_pode_cancelar = false, antecedencia_alteracao_horas = 24 where empresa_id = $1", [a.empresa]);
      await falha(db.query("insert into config_ia (empresa_id) values ($1)", [b.empresa]));
    });
    const { rows } = await db.query<{ ia_pode_cancelar: boolean }>("select ia_pode_cancelar from config_ia where empresa_id = $1", [a.empresa]);
    expect(rows[0].ia_pode_cancelar).toBe(false);
  });

  it("não edita config da IA de outra empresa (RLS)", async () => {
    await comoUsuario(db, a.usuario, () => db.query("update config_ia set ia_ativa = true where empresa_id = $1", [b.empresa]));
    const { rows } = await db.query<{ ia_ativa: boolean }>("select ia_ativa from config_ia where empresa_id = $1", [b.empresa]);
    expect(rows[0].ia_ativa).toBe(false);
  });

  it("não lê os tokens do Google", async () => {
    await db.query("insert into integracoes_google (empresa_id, refresh_token_cifrado) values ($1, 'v1.x')", [a.empresa]);
    const { rows } = await comoUsuario(db, a.usuario, () => db.query("select * from integracoes_google"));
    expect(rows).toHaveLength(0);
  });

  it("não insere agendamento nem mensagem direto (só o servidor)", async () => {
    await comoUsuario(db, a.usuario, async () => {
      await falha(
        db.query(
          "insert into mensagens (empresa_id, conversa_id, canal_id, direcao, autor, texto) values ($1, $2, $3, 'saida', 'ia', 'x')",
          [a.empresa, a.conversa, a.canal],
        ),
      );
      await falha(
        db.query(
          "insert into agendamentos (empresa_id, profissional_id, servico_id, cliente_id, periodo, chave_idempotencia) values ($1, $2, $3, $4, '[2027-03-01T13:00Z,2027-03-01T14:00Z)', 'direto')",
          [a.empresa, a.profissional, a.servico, a.cliente],
        ),
      );
    });
  });
});

describe("visitante sem login", () => {
  it("não lê nenhuma tabela", async () => {
    await db.exec("set role anon");
    try {
      await falha(db.query("select * from empresas"));
      await falha(db.query("select * from clientes"));
    } finally {
      await db.exec("reset role");
    }
  });
});
