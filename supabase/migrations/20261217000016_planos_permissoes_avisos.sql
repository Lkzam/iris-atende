-- 0016: planos por ramo, permissão por tela e aviso no WhatsApp do profissional.

-- 1) Aviso para o profissional: número opcional. Com ele, o profissional recebe os avisos dos próprios atendimentos
--    (além do número da empresa). Editável pelo painel (a política de profissionais já é "for all" para membros).
alter table public.profissionais add column if not exists whatsapp_aviso text;

-- 2) Plano por ramo: servicos (agenda de profissionais), reservas (quartos e mesas) ou completo (os dois).
--    Só o servidor muda (definir_plano): empresas tem grant de update só em colunas fixas (migração 0004).
alter table public.empresas add column if not exists plano text not null default 'completo';
do $$ begin
  alter table public.empresas add constraint empresas_plano_valido check (plano in ('servicos', 'reservas', 'completo'));
exception when duplicate_object then null; end $$;

-- Preço do plano completo. Os planos de um módulo só usam valor_mensal_centavos (o preço que já existia).
alter table public.cobranca_config add column if not exists valor_completo_centavos int not null default 19900;
do $$ begin
  alter table public.cobranca_config add constraint cobranca_valor_completo_minimo check (valor_completo_centavos >= 500);
exception when duplicate_object then null; end $$;

-- Empresas que já existiam: o plano sai do que elas usam hoje (serviço ativo, quarto/mesa ativo).
-- O valor da assinatura delas não muda aqui: só muda quando trocarem de plano.
update public.empresas e
set plano = case
  when s.tem and r.tem then 'completo'
  when r.tem then 'reservas'
  else 'servicos'
end
from (select e2.id, exists (select 1 from public.servicos sv where sv.empresa_id = e2.id and sv.ativo) as tem from public.empresas e2) s,
     (select e3.id,
             exists (select 1 from public.quartos q where q.empresa_id = e3.id and q.ativo)
             or exists (select 1 from public.mesas m where m.empresa_id = e3.id and m.ativo) as tem
      from public.empresas e3) r
where s.id = e.id and r.id = e.id;

-- Preço de um plano, lido da configuração de cobrança.
create or replace function public.preco_do_plano(p_plano text)
returns int language sql stable security definer set search_path = public as $$
  select case when p_plano = 'completo' then coalesce(c.valor_completo_centavos, 19900) else coalesce(c.valor_mensal_centavos, 9900) end
  from public.cobranca_config c where c.id
$$;
revoke all on function public.preco_do_plano(text) from public, anon, authenticated;
grant execute on function public.preco_do_plano(text) to service_role;

-- Troca o plano e o valor da assinatura juntos. Devolve o novo valor (centavos). Só o servidor chama.
create or replace function public.definir_plano(p_empresa uuid, p_plano text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_valor int;
begin
  if p_plano not in ('servicos', 'reservas', 'completo') then
    raise exception 'plano_invalido';
  end if;
  v_valor := public.preco_do_plano(p_plano);
  update public.empresas set plano = p_plano where id = p_empresa;
  if not found then
    raise exception 'empresa_nao_encontrada';
  end if;
  update public.assinaturas set valor_mensal_centavos = v_valor where empresa_id = p_empresa;
  return v_valor;
end $$;
revoke all on function public.definir_plano(uuid, text) from public, anon, authenticated;
grant execute on function public.definir_plano(uuid, text) to service_role;

-- Empresa nova: o teste grátis já nasce com o preço do plano dela.
create or replace function public.criar_assinatura_teste()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  cfg public.cobranca_config;
begin
  select * into cfg from public.cobranca_config where id;
  insert into public.assinaturas (empresa_id, teste_ate, valor_mensal_centavos)
  values (new.id, now() + make_interval(days => coalesce(cfg.dias_teste, 7)), public.preco_do_plano(new.plano))
  on conflict (empresa_id) do nothing;
  return new;
end $$;
revoke all on function public.criar_assinatura_teste() from public, anon, authenticated;

-- 3) Permissão por tela: telas = grupos que o usuário convidado abre (null = todas). O dono sempre vê tudo.
--    Só o servidor grava (membros não tem política de update para usuários).
alter table public.membros add column if not exists telas text[];
