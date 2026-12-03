-- Isolamento entre empresas (RLS).
-- Usuário logado no painel só enxerga linhas das empresas em que é membro.
-- O worker do WhatsApp usa a service_role (ignora RLS) e SEMPRE filtra por empresa_id no código.

-- Empresas do usuário logado. security definer para não cair em recursão na política de membros.
create or replace function public.minhas_empresas() returns setof uuid
language sql stable security definer set search_path = public as $$
  select empresa_id from public.membros where usuario_id = auth.uid()
$$;
revoke all on function public.minhas_empresas() from public;
grant execute on function public.minhas_empresas() to authenticated;

alter table public.empresas enable row level security;
alter table public.membros enable row level security;
alter table public.canais enable row level security;
alter table public.profissionais enable row level security;
alter table public.servicos enable row level security;
alter table public.profissional_servicos enable row level security;
alter table public.horarios_trabalho enable row level security;
alter table public.bloqueios enable row level security;
alter table public.clientes enable row level security;
alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;
alter table public.agendamentos enable row level security;
alter table public.notificacoes enable row level security;
alter table public.config_ia enable row level security;
alter table public.integracoes_google enable row level security;  -- sem política: só service_role

create policy empresas_leitura on public.empresas for select to authenticated
  using (id in (select public.minhas_empresas()));
create policy empresas_edicao on public.empresas for update to authenticated
  using (id in (select public.minhas_empresas())) with check (id in (select public.minhas_empresas()));

create policy membros_leitura on public.membros for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));

-- Leitura para membros; escrita do canal só pelo servidor (cria instância na Evolution e guarda o hash do segredo).
create policy canais_leitura on public.canais for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));

-- Tabelas que o painel edita livremente dentro da própria empresa.
do $$
declare t text;
begin
  foreach t in array array[
    'profissionais', 'servicos', 'profissional_servicos', 'horarios_trabalho', 'bloqueios',
    'clientes', 'config_ia'
  ] loop
    execute format(
      'create policy %1$s_membros on public.%1$I for all to authenticated
         using (empresa_id in (select public.minhas_empresas()))
         with check (empresa_id in (select public.minhas_empresas()))', t);
  end loop;
end $$;

-- Conversas: o painel lê e pode assumir/devolver (update). Criação só pelo webhook.
create policy conversas_leitura on public.conversas for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy conversas_edicao on public.conversas for update to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));

-- Mensagens, agendamentos e avisos: leitura no painel; escrita pelo servidor (que valida e envia).
create policy mensagens_leitura on public.mensagens for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy agendamentos_leitura on public.agendamentos for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy notificacoes_leitura on public.notificacoes for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
