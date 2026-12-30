-- Vagas por serviço: um serviço pode aceitar mais de um cliente no mesmo horário (ex.: lava-jato, até 5 carros).
--   servicos.vagas_por_horario null = como sempre foi: um cliente por vez para cada profissional
--   servicos.vagas_por_horario = N  = até N ao mesmo tempo, somando todos os profissionais que fazem o serviço
-- Continua valendo: o mesmo profissional nunca tem dois serviços DIFERENTES ao mesmo tempo.
-- A trava fica no banco (gatilho com o serviço bloqueado), então vale para a IA, o painel e a remarcação.
-- Pode rodar de novo sem problema.

begin;

alter table public.servicos add column if not exists vagas_por_horario integer;
alter table public.servicos drop constraint if exists servicos_vagas_por_horario_check;
alter table public.servicos add constraint servicos_vagas_por_horario_check check (vagas_por_horario between 2 and 100);

-- Copiado do serviço pelo gatilho: diz se este agendamento pode dividir o horário com outros do mesmo serviço.
alter table public.agendamentos add column if not exists compartilhado boolean not null default false;

-- A trava antiga (nenhuma sobreposição por profissional) vira duas:
alter table public.agendamentos drop constraint if exists agendamentos_servicos_diferentes;
alter table public.agendamentos add constraint agendamentos_servicos_diferentes
  exclude using gist (profissional_id with =, servico_id with <>, periodo with &&) where (status = 'confirmado');
alter table public.agendamentos drop constraint if exists agendamentos_sem_sobreposicao;
alter table public.agendamentos add constraint agendamentos_sem_sobreposicao
  exclude using gist (profissional_id with =, periodo with &&) where (status = 'confirmado' and not compartilhado);

-- Mesmo serviço no mesmo horário: conta as vagas. O erro é o mesmo da constraint (exclusion_violation), que
-- criar_agendamento e remarcar_agendamento já devolvem como 'conflito'.
create or replace function public.agendamento_confere_vagas() returns trigger
language plpgsql set search_path = public as $$
declare
  v_vagas integer;
  v_pico integer;
begin
  if new.status <> 'confirmado' then
    return new;
  end if;

  -- Bloqueia o serviço até o fim da transação: dois pedidos pela última vaga entram em fila.
  select vagas_por_horario into v_vagas from public.servicos
   where id = new.servico_id and empresa_id = new.empresa_id
   for no key update;
  new.compartilhado := v_vagas is not null;

  if v_vagas is null then
    -- O serviço já foi de várias vagas e voltou a ser um por vez: os antigos ainda ocupam o profissional.
    if exists (
      select 1 from public.agendamentos a
       where a.empresa_id = new.empresa_id and a.profissional_id = new.profissional_id and a.servico_id = new.servico_id
         and a.status = 'confirmado' and a.id <> new.id and a.periodo && new.periodo
    ) then
      raise exception 'horário ocupado' using errcode = 'exclusion_violation';
    end if;
    return new;
  end if;

  -- Maior número de atendimentos ao mesmo tempo dentro do período pedido. Só pode mudar para cima quando um
  -- começa: basta olhar o início do pedido e o início de cada um que cruza.
  with cruzam as (
    select a.periodo from public.agendamentos a
     where a.empresa_id = new.empresa_id and a.servico_id = new.servico_id
       and a.status = 'confirmado' and a.id <> new.id and a.periodo && new.periodo
  ), momentos as (
    select lower(new.periodo) as t
    union
    select lower(periodo) from cruzam where lower(periodo) > lower(new.periodo)
  )
  select max((select count(*) from cruzam c where c.periodo @> m.t)) into v_pico from momentos m;

  if v_pico >= v_vagas then
    raise exception 'sem vaga nesse horário' using errcode = 'exclusion_violation';
  end if;
  return new;
end $$;

drop trigger if exists agendamentos_confere_vagas on public.agendamentos;
create trigger agendamentos_confere_vagas
  before insert or update of periodo, profissional_id, servico_id, status on public.agendamentos
  for each row execute function public.agendamento_confere_vagas();

commit;
