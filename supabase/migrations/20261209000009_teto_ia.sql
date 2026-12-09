-- Teto de gasto de IA por empresa, por mês (horário de Brasília). Idempotente.
--
-- Padrão em cobranca_config.teto_ia_usd_mes; uma empresa pode ter o próprio (assinaturas.teto_ia_usd_mes).
-- Chegou no teto: a IA pausa até virar o mês (ou até o dono do sistema aumentar o teto). Conta tudo que custa,
-- inclusive o simulador. Empresa "isenta" (conta da casa) não tem teto. Regra em src/lib/assinatura/teto.ts.

alter table public.cobranca_config
  add column if not exists teto_ia_usd_mes numeric(10, 2) not null default 12 check (teto_ia_usd_mes > 0);

alter table public.assinaturas
  add column if not exists teto_ia_usd_mes numeric(10, 2) check (teto_ia_usd_mes is null or teto_ia_usd_mes > 0),
  -- mês ('2026-12') em que a empresa já foi avisada de que bateu o teto: avisa uma vez só por mês
  add column if not exists teto_avisado_mes text;

-- Gasto estimado de IA da empresa no mês corrente (Brasília). Só o servidor chama.
create or replace function public.gasto_ia_do_mes(p_empresa uuid)
returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(custo_usd), 0)
  from public.uso_ia
  where empresa_id = p_empresa
    and criado_em >= (date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo');
$$;
revoke all on function public.gasto_ia_do_mes(uuid) from public, anon, authenticated;
grant execute on function public.gasto_ia_do_mes(uuid) to service_role;
