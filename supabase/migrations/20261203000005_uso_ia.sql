-- Gasto de IA por empresa: uma linha por modelo em cada resposta da IA (inclusive no simulador, que também custa).
-- Serve para o dono do sistema saber quanto cada empresa gasta e cobrar sem prejuízo.

create table public.uso_ia (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  conversa_id uuid,                 -- sem FK: o histórico de gasto fica mesmo se a conversa for apagada
  resposta_id uuid not null,        -- agrupa as linhas de uma mesma resposta (pode ter mais de um modelo)
  simulacao boolean not null default false,
  modelo text not null,
  tokens_entrada integer not null default 0 check (tokens_entrada >= 0),
  tokens_saida integer not null default 0 check (tokens_saida >= 0),
  tokens_cache_escrita integer not null default 0 check (tokens_cache_escrita >= 0),
  tokens_cache_leitura integer not null default 0 check (tokens_cache_leitura >= 0),
  custo_usd numeric(12, 6),         -- estimado pela tabela de preços do código; null se o modelo não estiver nela
  criado_em timestamptz not null default now()
);
create index uso_ia_empresa_data_idx on public.uso_ia (empresa_id, criado_em);

-- Só o servidor grava; o painel só lê o da própria empresa.
alter table public.uso_ia enable row level security;
create policy uso_ia_leitura on public.uso_ia for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
revoke all on public.uso_ia from anon, authenticated;
grant select on public.uso_ia to authenticated;

-- Resumo por empresa para a página do dono do sistema (/admin). Só o servidor chama (service_role).
create or replace function public.uso_ia_por_empresa(p_desde timestamptz, p_ate timestamptz)
returns table (
  empresa_id uuid, empresa_nome text, conversas bigint, respostas bigint, respostas_simulador bigint,
  tokens_entrada bigint, tokens_saida bigint, custo_usd numeric, custo_simulador_usd numeric
)
language sql stable security invoker set search_path = public as $$
  select e.id, e.nome,
         count(distinct u.conversa_id) filter (where not u.simulacao),
         count(distinct u.resposta_id) filter (where not u.simulacao),
         count(distinct u.resposta_id) filter (where u.simulacao),
         coalesce(sum(u.tokens_entrada + u.tokens_cache_escrita + u.tokens_cache_leitura), 0),
         coalesce(sum(u.tokens_saida), 0),
         coalesce(sum(u.custo_usd) filter (where not u.simulacao), 0),
         coalesce(sum(u.custo_usd) filter (where u.simulacao), 0)
  from public.empresas e
  left join public.uso_ia u on u.empresa_id = e.id and u.criado_em >= p_desde and u.criado_em < p_ate
  group by e.id, e.nome
  order by coalesce(sum(u.custo_usd), 0) desc, e.nome
$$;
revoke all on function public.uso_ia_por_empresa(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.uso_ia_por_empresa(timestamptz, timestamptz) to service_role;
