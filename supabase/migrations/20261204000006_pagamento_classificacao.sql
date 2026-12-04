-- Pagamento opcional, classificação estruturada dos atendimentos (com alertas) e resiliência quando a IA cai.

-- Pode ser rodada de novo sem erro (if not exists). A chave (empresa_id, id) de conversas vem da 0004;
-- se faltar no banco, é criada aqui (a classificação precisa dela para não apontar para conversa de outra empresa).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.conversas'::regclass and contype in ('u', 'p')
      and conkey::int[] @> array[
        (select attnum from pg_attribute where attrelid = 'public.conversas'::regclass and attname = 'empresa_id'),
        (select attnum from pg_attribute where attrelid = 'public.conversas'::regclass and attname = 'id')
      ]::int[]
      and array_length(conkey, 1) = 2
  ) then
    alter table public.conversas add constraint conversas_empresa_id_uk unique (empresa_id, id);
  end if;
end $$;

-- 1) Pagamento: cada empresa decide se a IA pergunta como o cliente quer pagar e se manda a chave Pix.
alter table public.config_ia
  add column if not exists pagamento_perguntar boolean not null default false,
  add column if not exists pagamento_pix_chave text check (pagamento_pix_chave is null or length(pagamento_pix_chave) <= 140),
  add column if not exists pagamento_pix_titular text check (pagamento_pix_titular is null or length(pagamento_pix_titular) <= 100),
  add column if not exists pagamento_instrucoes text check (pagamento_instrucoes is null or length(pagamento_instrucoes) <= 600);
grant update (pagamento_perguntar, pagamento_pix_chave, pagamento_pix_titular, pagamento_instrucoes)
  on public.config_ia to authenticated;

-- Como o cliente disse que vai pagar (a IA não confirma pagamento: só registra a escolha).
alter table public.agendamentos
  add column if not exists forma_pagamento text check (forma_pagamento in ('pix', 'presencial'));

-- 2) Classificação: a cada mensagem do cliente, a IA devolve um JSON validado (categoria, prioridade, assunto,
--    precisa_humano). Tudo fica guardado (dá para medir); o que precisa de pessoa vira alerta no painel.
create table if not exists public.classificacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  conversa_id uuid not null,
  categoria text not null check (categoria in (
    'agendamento', 'alteracao', 'duvida', 'financeiro', 'reclamacao', 'urgencia', 'outro', 'sistema'
  )),
  prioridade text not null check (prioridade in ('baixa', 'media', 'alta')),
  prioridade_peso smallint generated always as (
    case prioridade when 'alta' then 3 when 'media' then 2 else 1 end
  ) stored,
  assunto text not null check (length(assunto) between 1 and 200),
  precisa_humano boolean not null,
  alerta boolean not null default false,   -- aparece no painel até alguém marcar como resolvido
  simulacao boolean not null default false, -- "Testar a IA": guarda, mas nunca alerta
  modelo text not null,                     -- quem classificou (modelo da IA ou 'sistema')
  versao_prompt text not null,              -- para comparar versões na avaliação
  resolvido_em timestamptz,
  resolvido_por uuid,
  criado_em timestamptz not null default now(),
  foreign key (empresa_id, conversa_id) references public.conversas (empresa_id, id) on delete cascade
);
create index if not exists classificacoes_alertas_idx on public.classificacoes (empresa_id, prioridade_peso desc, criado_em desc)
  where alerta and resolvido_em is null;
create index if not exists classificacoes_empresa_idx on public.classificacoes (empresa_id, criado_em desc);
create index if not exists classificacoes_conversa_idx on public.classificacoes (conversa_id, criado_em desc);

-- Só o servidor cria; o painel lê o da própria empresa e só pode marcar como resolvido.
alter table public.classificacoes enable row level security;
drop policy if exists classificacoes_leitura on public.classificacoes;
create policy classificacoes_leitura on public.classificacoes for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
drop policy if exists classificacoes_resolver on public.classificacoes;
create policy classificacoes_resolver on public.classificacoes for update to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
revoke all on public.classificacoes from anon, authenticated;
grant select on public.classificacoes to authenticated;
grant update (resolvido_em, resolvido_por) on public.classificacoes to authenticated;

-- 3) IA fora do ar: a mensagem do cliente continua pendente e a conversa guarda quando tentar de novo.
alter table public.conversas
  add column if not exists ia_falhas integer not null default 0 check (ia_falhas >= 0),
  add column if not exists ia_proxima_tentativa timestamptz,
  add column if not exists ia_ultimo_erro text;
