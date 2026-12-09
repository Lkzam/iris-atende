-- Assinatura mensal (Asaas). Idempotente: pode rodar de novo sem erro.
--
-- Regras (código em src/lib/assinatura/situacao.ts):
--   * toda empresa nasce com TESTE GRÁTIS de cobranca_config.dias_teste dias;
--   * cada pagamento confirmado no Asaas libera +30 dias a partir do que for maior: hoje ou a validade atual;
--   * passou da validade: dias_tolerancia de aviso; depois disso a IA para e o painel abre só a assinatura;
--   * bloqueio manual (admin) corta na hora; isenta = conta da casa, nunca cobra nem bloqueia.
-- Quem escreve aqui é só o servidor (service_role): o painel lê a própria assinatura.

-- 1) Configuração global da cobrança (uma linha só), editada pelo painel admin (xmlbot-admin).
create table if not exists public.cobranca_config (
  id boolean primary key default true check (id),
  valor_mensal_centavos int not null default 9900 check (valor_mensal_centavos >= 500),
  dias_teste int not null default 7 check (dias_teste between 0 and 90),
  dias_tolerancia int not null default 5 check (dias_tolerancia between 0 and 30),
  atualizado_em timestamptz not null default now()
);
insert into public.cobranca_config (id) values (true) on conflict (id) do nothing;

-- 2) Uma assinatura por empresa.
create table if not exists public.assinaturas (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  teste_ate timestamptz not null,
  pago_ate timestamptz,
  valor_mensal_centavos int not null check (valor_mensal_centavos >= 0),
  bloqueada boolean not null default false,
  motivo_bloqueio text,
  isenta boolean not null default false,
  asaas_customer_id text,
  asaas_subscription_id text unique,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- 3) Pagamentos confirmados (histórico). O id do Asaas é único: webhook repetido ou "já paguei" não duplica.
create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  asaas_payment_id text not null unique,
  valor_centavos int not null check (valor_centavos >= 0),
  pago_em timestamptz not null,
  dias_liberados int not null check (dias_liberados > 0),
  pago_ate_depois timestamptz not null,
  criado_em timestamptz not null default now()
);
create index if not exists pagamentos_empresa_idx on public.pagamentos (empresa_id, pago_em desc);

-- 4) Empresa nova ganha o teste grátis sozinha (inclusive as criadas por criar_empresa).
create or replace function public.criar_assinatura_teste()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  cfg public.cobranca_config;
begin
  select * into cfg from public.cobranca_config where id;
  insert into public.assinaturas (empresa_id, teste_ate, valor_mensal_centavos)
  values (new.id, now() + make_interval(days => coalesce(cfg.dias_teste, 7)), coalesce(cfg.valor_mensal_centavos, 9900))
  on conflict (empresa_id) do nothing;
  return new;
end $$;
revoke all on function public.criar_assinatura_teste() from public, anon, authenticated;

drop trigger if exists empresas_assinatura_teste on public.empresas;
create trigger empresas_assinatura_teste after insert on public.empresas
  for each row execute function public.criar_assinatura_teste();

-- Empresas que já existiam: começam o teste agora.
insert into public.assinaturas (empresa_id, teste_ate, valor_mensal_centavos)
select e.id,
       now() + make_interval(days => (select dias_teste from public.cobranca_config where id)),
       (select valor_mensal_centavos from public.cobranca_config where id)
from public.empresas e
on conflict (empresa_id) do nothing;

-- 5) Registrar pagamento: atômico e idempotente. Devolve a nova validade, ou null se o pagamento já existia.
create or replace function public.registrar_pagamento(
  p_empresa uuid,
  p_asaas_payment_id text,
  p_valor_centavos int,
  p_pago_em timestamptz,
  p_dias int default 30
) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  a public.assinaturas;
  base timestamptz;
  nova timestamptz;
begin
  if p_dias is null or p_dias <= 0 then raise exception 'dias inválidos'; end if;
  select * into a from public.assinaturas where empresa_id = p_empresa for update;
  if not found then raise exception 'assinatura inexistente'; end if;
  if exists (select 1 from public.pagamentos where asaas_payment_id = p_asaas_payment_id) then
    return null;
  end if;
  -- Soma a partir do que for maior: hoje, o fim do teste ou a validade paga (quem paga adiantado não perde dias).
  base := greatest(now(), a.teste_ate, coalesce(a.pago_ate, a.teste_ate));
  nova := base + make_interval(days => p_dias);
  insert into public.pagamentos (empresa_id, asaas_payment_id, valor_centavos, pago_em, dias_liberados, pago_ate_depois)
  values (p_empresa, p_asaas_payment_id, p_valor_centavos, p_pago_em, p_dias, nova);
  update public.assinaturas set pago_ate = nova, atualizado_em = now() where empresa_id = p_empresa;
  return nova;
end $$;
revoke all on function public.registrar_pagamento(uuid, text, int, timestamptz, int) from public, anon, authenticated;
grant execute on function public.registrar_pagamento(uuid, text, int, timestamptz, int) to service_role;

-- 6) Permissões: o painel só LÊ a própria assinatura e pagamentos; a config de preço é pública para quem está logado.
alter table public.cobranca_config enable row level security;
alter table public.assinaturas enable row level security;
alter table public.pagamentos enable row level security;

drop policy if exists cobranca_config_leitura on public.cobranca_config;
create policy cobranca_config_leitura on public.cobranca_config for select to authenticated using (true);
drop policy if exists assinaturas_leitura on public.assinaturas;
create policy assinaturas_leitura on public.assinaturas for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
drop policy if exists pagamentos_leitura on public.pagamentos;
create policy pagamentos_leitura on public.pagamentos for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));

revoke all on public.cobranca_config from anon, authenticated;
revoke all on public.assinaturas from anon, authenticated;
revoke all on public.pagamentos from anon, authenticated;
grant select on public.cobranca_config to authenticated;
grant select on public.assinaturas to authenticated;
grant select on public.pagamentos to authenticated;
