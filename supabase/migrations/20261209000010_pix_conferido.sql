-- Pix pela conversa: o dono confere no app do banco e marca como recebido no painel.
-- A IA nunca confirma pagamento; só a equipe, por aqui.
alter table public.agendamentos
  add column if not exists pagamento_confirmado_em timestamptz,
  add column if not exists pagamento_confirmado_por uuid references auth.users (id) on delete set null;
