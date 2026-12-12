-- Fechamento por área: um bloqueio "de todos" (sem profissional) pode fechar tudo ou só uma parte do negócio.
--   tudo    = agenda, quartos e mesas (o padrão; os bloqueios "todos" que já existem continuam assim)
--   agenda  = só os agendamentos dos profissionais
--   quartos = só as reservas de quarto (ex.: pousada em recesso, restaurante aberto)
--   mesas   = só as reservas de mesa (ex.: restaurante fechado, pousada aberta)
-- Folga de um profissional é sempre 'agenda'.
-- Antes: "todos" fechava agenda e mesas, mas não os quartos. Agora 'tudo' fecha os quartos também.

alter table public.bloqueios add column if not exists area text not null default 'tudo';
alter table public.bloqueios drop constraint if exists bloqueios_area_check;
alter table public.bloqueios add constraint bloqueios_area_check check (area in ('tudo', 'agenda', 'quartos', 'mesas'));
-- Folga de profissional é sempre 'agenda': o gatilho acerta sozinho (o código antigo, sem a coluna, continua funcionando).
create or replace function public.bloqueio_area_do_profissional() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.profissional_id is not null then
    new.area := 'agenda';
  end if;
  return new;
end $$;
drop trigger if exists bloqueios_area_profissional on public.bloqueios;
create trigger bloqueios_area_profissional before insert or update on public.bloqueios
  for each row execute function public.bloqueio_area_do_profissional();
update public.bloqueios set area = 'agenda' where profissional_id is not null and area <> 'agenda';

-- Noites em que a pousada está fechada (algum bloqueio 'tudo' ou 'quartos' cruza o dia, no fuso da empresa).
create or replace function public.reserva_noites_fechadas(p_empresa uuid, p_entrada date, p_saida date)
returns date[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(n.noite order by n.noite), '{}')
  from (select d::date as noite from generate_series(p_entrada::timestamp, (p_saida - 1)::timestamp, interval '1 day') d) n
  join public.empresas e on e.id = p_empresa
  where exists (
    select 1 from public.bloqueios b
     where b.empresa_id = p_empresa
       and b.profissional_id is null
       and b.area in ('tudo', 'quartos')
       and b.periodo && tstzrange(n.noite::timestamp at time zone e.fuso, (n.noite + 1)::timestamp at time zone e.fuso)
  )
$$;

-- Noite fechada conta como indisponível: criar_reserva e remarcar_reserva já recusam com 'lotado' e as noites.
-- (O código confere antes e dá a mensagem certa, "fechado"; aqui é a trava.)
create or replace function public.reserva_noites_lotadas(p_quarto uuid, p_entrada date, p_saida date, p_ignorar uuid)
returns date[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(distinct t.noite order by t.noite), '{}')
  from (
    select n.noite
      from (select d::date as noite from generate_series(p_entrada::timestamp, (p_saida - 1)::timestamp, interval '1 day') d) n
     where (
       select count(*) from public.reservas r
        where r.quarto_id = p_quarto
          and r.status in ('aguardando_sinal', 'confirmada')
          and r.entrada <= n.noite and r.saida > n.noite
          and r.id is distinct from p_ignorar
     ) >= (select q.quantidade from public.quartos q where q.id = p_quarto)
    union
    select unnest(public.reserva_noites_fechadas((select q.empresa_id from public.quartos q where q.id = p_quarto), p_entrada, p_saida))
  ) t
$$;

-- Restaurante fechado = bloqueio 'tudo' ou 'mesas'.
create or replace function public.mesa_impedimento(p_empresa uuid, p_periodo tstzrange, p_pessoas integer, p_origem text)
returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_max integer;
begin
  select mesa_grupo_max into v_max from public.config_ia where empresa_id = p_empresa;
  if p_origem = 'ia' and p_pessoas > coalesce(v_max, 10) then
    return jsonb_build_object('resultado', 'grupo_grande', 'maximo', coalesce(v_max, 10));
  end if;
  if not exists (select 1 from public.mesas where empresa_id = p_empresa and ativo and lugares >= p_pessoas) then
    return jsonb_build_object('resultado', 'sem_mesa');
  end if;
  if exists (
    select 1 from public.bloqueios b
     where b.empresa_id = p_empresa and b.profissional_id is null and b.area in ('tudo', 'mesas') and b.periodo && p_periodo
  ) then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'restaurante fechado nesse horário');
  end if;
  return null;
end $$;

revoke all on function public.reserva_noites_fechadas(uuid, date, date) from public, anon, authenticated;
grant execute on function public.reserva_noites_fechadas(uuid, date, date) to service_role;
