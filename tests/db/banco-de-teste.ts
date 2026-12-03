// Postgres de verdade em memória (PGlite) com as migrações do projeto aplicadas.
// Imita o mínimo do Supabase: schema auth, auth.uid() e os papéis anon/authenticated/service_role.
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const PASTA_MIGRACOES = path.resolve(process.cwd(), "supabase/migrations");

const IMITACAO_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`;

export async function criarBanco(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { btree_gist } });
  await db.exec(IMITACAO_SUPABASE);
  for (const arquivo of readdirSync(PASTA_MIGRACOES).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(PASTA_MIGRACOES, arquivo), "utf8"));
  }
  return db;
}

/** Executa como usuário logado do painel (RLS ligada). */
export async function comoUsuario<T>(db: PGlite, usuarioId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${usuarioId}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

export interface Cenario {
  empresa: string;
  profissional: string;
  servico: string;
  cliente: string;
  canal: string;
  conversa: string;
  usuario: string;
}

let contador = 0;

/** Cria uma empresa completa (dono, profissional que faz um serviço de 60 min, cliente e conversa). */
export async function criarCenario(db: PGlite, nome = "Salão Teste"): Promise<Cenario> {
  contador += 1;
  const usuario = crypto.randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2)", [usuario, `dono${contador}@teste.dev`]);
  await db.exec(`select set_config('request.jwt.claim.sub', '${usuario}', false);`);
  const { rows } = await db.query<{ id: string }>("select public.criar_empresa($1, 'salao') as id", [nome]);
  await db.exec(`select set_config('request.jwt.claim.sub', '', false);`);
  const empresa = rows[0].id;

  const um = async (sql: string, params: unknown[]) => (await db.query<{ id: string }>(sql, params)).rows[0].id;
  const profissional = await um("insert into profissionais (empresa_id, nome) values ($1, 'Ana') returning id", [empresa]);
  const servico = await um(
    "insert into servicos (empresa_id, nome, duracao_min, preco_centavos) values ($1, 'Corte', 60, 5000) returning id",
    [empresa],
  );
  await db.query("insert into profissional_servicos (empresa_id, profissional_id, servico_id) values ($1, $2, $3)", [
    empresa,
    profissional,
    servico,
  ]);
  const cliente = await um("insert into clientes (empresa_id, telefone, nome) values ($1, $2, 'Fulano') returning id", [
    empresa,
    `55119999${String(contador).padStart(4, "0")}`,
  ]);
  const canal = await um(
    "insert into canais (empresa_id, instancia, webhook_token_hash) values ($1, $2, $3) returning id",
    [empresa, `inst-${contador}-${empresa.slice(0, 8)}`, `hash-${crypto.randomUUID()}`],
  );
  const conversa = await um(
    "insert into conversas (empresa_id, canal_id, cliente_id) values ($1, $2, $3) returning id",
    [empresa, canal, cliente],
  );
  return { empresa, profissional, servico, cliente, canal, conversa, usuario };
}
