-- Reservas de mesa (restaurante): tipos de mesa por tamanho com quantidade, horários em que aceita reserva
-- e reservas que seguram uma mesa por um tempo fixo (mesa_duracao_min). Grupo vai para a menor mesa livre que cabe.
-- Pode ser rodada de novo sem erro.

-- 1) Nicho novo ----------------------------------------------------------------------------------
alter table public.empresas drop constraint if exists empresas_nicho_check;
alter table public.empresas add constraint empresas_nicho_check
  check (nicho in ('salao', 'clinica_odontologica', 'pousada', 'restaurante', 'outro'));

-- 2) Regras do restaurante -------------------------------------------------------------------------
alter table public.config_ia
  add column if not exists mesa_duracao_min integer not null default 120,
  add column if not exists mesa_intervalo_min integer not null default 30,
  add column if not exists mesa_tolerancia_min integer not null default 15,
  add column if not exists mesa_grupo_max integer not null default 10;
alter table public.config_ia drop constraint if exists config_ia_mesa_check;
alter table public.config_ia add constraint config_ia_mesa_check check (
  mesa_duracao_min between 30 and 360
  and mesa_intervalo_min in (15, 30, 60)
  and mesa_tolerancia_min between 0 and 120
  and mesa_grupo_max between 1 and 100
);
grant update (mesa_duracao_min, mesa_intervalo_min, mesa_tolerancia_min, mesa_grupo_max) on public.config_ia to authenticated;

-- 3) Tipos de mesa ---------------------------------------------------------------------------------
create table if not exists public.mesas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  lugares integer not null check (lugares between 1 and 50),            -- quantas pessoas cabem
  quantidade integer not null check (quantidade between 1 and 300),     -- quantas mesas desse tamanho existem
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id)
);
create index if not exists mesas_empresa_idx on public.mesas (empresa_id);
alter table public.mesas enable row level security;
drop policy if exists mesas_membros on public.mesas;
create policy mesas_membros on public.mesas for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
revoke all on public.mesas from anon;

-- Horários em que o restaurante aceita reserva: início da mesa de `inicio` até `fim` (inclusive), por dia da semana
-- (1 = segunda ... 7 = domingo, como em horarios_trabalho). Vários por dia (almoço e jantar).
create table if not exists public.mesa_horarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 1 and 7),
  inicio time not null,
  fim time not null,
  check (fim >= inicio)
);
create index if not exists mesa_horarios_empresa_idx on public.mesa_horarios (empresa_id, dia_semana);
alter table public.mesa_horarios enable row level security;
drop policy if exists mesa_horarios_membros on public.mesa_horarios;
create policy mesa_horarios_membros on public.mesa_horarios for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
revoke all on public.mesa_horarios from anon;

-- 4) Reservas de mesa -----------------------------------------------------------------------------
create table if not exists public.reservas_mesa (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  mesa_id uuid not null,                            -- o tipo de mesa (tamanho) que a reserva ocupa
  cliente_id uuid,                                  -- vazio em reserva manual sem WhatsApp
  conversa_id uuid references public.conversas (id) on delete set null,
  nome_cliente text check (nome_cliente is null or length(nome_cliente) <= 120),
  pessoas integer not null check (pessoas between 1 and 100),
  periodo tstzrange not null check (not isempty(periodo)),
  status text not null default 'confirmada' check (status in ('confirmada', 'cancelada', 'concluida', 'nao_compareceu')),
  observacao text check (observacao is null or length(observacao) <= 600),
  origem text not null default 'ia' check (origem in ('ia', 'painel')),
  chave_idempotencia text not null,
  cancelada_motivo text,
  google_event_id text,
  google_calendario text,
  google_sync text not null default 'pendente' check (google_sync in ('pendente', 'ok', 'erro', 'nao_aplicavel')),
  google_erro text,
  lembrete_enviado_em timestamptz,
  lembrete_tentativas integer not null default 0,
  lembrete_erro text,
  cliente_confirmou_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (empresa_id, chave_idempotencia),
  foreign key (empresa_id, mesa_id) references public.mesas (empresa_id, id),
  foreign key (empresa_id, cliente_id) references public.clientes (empresa_id, id) on delete cascade
);
create index if not exists reservas_mesa_empresa_idx on public.reservas_mesa (empresa_id, (lower(periodo)));
create index if not exists reservas_mesa_ocupando_idx on public.reservas_mesa using gist (mesa_id, periodo)
  where status = 'confirmada';
create index if not exists reservas_mesa_cliente_idx on public.reservas_mesa (cliente_id);
create index if not exists reservas_mesa_sync_idx on public.reservas_mesa (atualizado_em) where google_sync in ('pendente', 'erro');

drop trigger if exists reservas_mesa_atualizado on public.reservas_mesa;
create trigger reservas_mesa_atualizado before update on public.reservas_mesa
  for each row execute function public.tocar_atualizado_em();

-- Mudou o horário: lembrete e confirmação antigos não valem mais.
create or replace function public.reservas_mesa_zera_lembrete() returns trigger
language plpgsql as $$
begin
  if lower(new.periodo) is distinct from lower(old.periodo) then
    new.lembrete_enviado_em := null;
    new.lembrete_tentativas := 0;
    new.lembrete_erro := null;
    new.cliente_confirmou_em := null;
  end if;
  return new;
end $$;
drop trigger if exists reservas_mesa_zera_lembrete on public.reservas_mesa;
create trigger reservas_mesa_zera_lembrete before update of periodo on public.reservas_mesa
  for each row execute function public.reservas_mesa_zera_lembrete();

-- Painel lê; só o servidor escreve (pela função com trava).
alter table public.reservas_mesa enable row level security;
drop policy if exists reservas_mesa_leitura on public.reservas_mesa;
create policy reservas_mesa_leitura on public.reservas_mesa for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
revoke all on public.reservas_mesa from anon, authenticated;
grant select on public.reservas_mesa to authenticated;

alter table public.notificacoes add column if not exists reserva_mesa_id uuid references public.reservas_mesa (id) on delete cascade;
alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'agendamento_criado', 'agendamento_remarcado', 'agendamento_cancelado', 'atendente_solicitado',
  'reserva_criada', 'reserva_remarcada', 'reserva_cancelada',
  'mesa_reservada', 'mesa_remarcada', 'mesa_cancelada'
));

-- 5) Funções (só o servidor chama) ----------------------------------------------------------------

-- Escolhe a menor mesa ativa que cabe o grupo e ainda tem unidade livre no período.
-- Chamar só com as mesas da empresa travadas (for update). p_ignorar: a própria reserva numa remarcação.
create or replace function public.mesa_livre(p_empresa uuid, p_periodo tstzrange, p_pessoas integer, p_ignorar uuid)
returns uuid
language sql stable set search_path = public as $$
  select m.id
    from public.mesas m
   where m.empresa_id = p_empresa
     and m.ativo
     and m.lugares >= p_pessoas
     and (
       select count(*) from public.reservas_mesa r
        where r.mesa_id = m.id
          and r.status = 'confirmada'
          and r.periodo && p_periodo
          and r.id is distinct from p_ignorar
     ) < m.quantidade
   order by m.lugares, m.criado_em, m.id
   limit 1
$$;

-- Motivo de não poder reservar (antes de procurar mesa): grupo grande, nenhuma mesa cabe, restaurante fechado.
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
     where b.empresa_id = p_empresa and b.profissional_id is null and b.periodo && p_periodo
  ) then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'restaurante fechado nesse horário');
  end if;
  return null;
end $$;

-- Cria a reserva. Garantias:
--   * capacidade: trava as mesas da empresa e conta as reservas que cruzam o período (resultado 'lotado');
--   * idempotência: a mesma chave devolve a reserva já criada ('existente');
--   * isolamento: mesa e cliente precisam ser da mesma empresa (FKs compostas).
create or replace function public.criar_reserva_mesa(
  p_empresa uuid,
  p_cliente uuid,
  p_conversa uuid,
  p_inicio timestamptz,
  p_pessoas integer,
  p_chave text,
  p_origem text default 'ia',
  p_nome_cliente text default null,
  p_observacao text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_existente public.reservas_mesa;
  v_nova public.reservas_mesa;
  v_duracao integer;
  v_periodo tstzrange;
  v_mesa uuid;
  v_impedimento jsonb;
begin
  if p_pessoas is null or p_pessoas < 1 then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'número de pessoas inválido');
  end if;

  select * into v_existente from public.reservas_mesa where empresa_id = p_empresa and chave_idempotencia = p_chave;
  if found then
    return jsonb_build_object('resultado', 'existente', 'reserva', to_jsonb(v_existente));
  end if;

  select mesa_duracao_min into v_duracao from public.config_ia where empresa_id = p_empresa;
  v_periodo := tstzrange(p_inicio, p_inicio + make_interval(mins => coalesce(v_duracao, 120)), '[)');

  v_impedimento := public.mesa_impedimento(p_empresa, v_periodo, p_pessoas, p_origem);
  if v_impedimento is not null then
    return v_impedimento;
  end if;

  -- Trava: uma reserva por vez neste restaurante (a contagem abaixo fica correta).
  perform 1 from public.mesas where empresa_id = p_empresa order by id for update;

  select * into v_existente from public.reservas_mesa where empresa_id = p_empresa and chave_idempotencia = p_chave;
  if found then
    return jsonb_build_object('resultado', 'existente', 'reserva', to_jsonb(v_existente));
  end if;

  v_mesa := public.mesa_livre(p_empresa, v_periodo, p_pessoas, null);
  if v_mesa is null then
    return jsonb_build_object('resultado', 'lotado');
  end if;

  begin
    insert into public.reservas_mesa (
      empresa_id, mesa_id, cliente_id, conversa_id, nome_cliente, pessoas, periodo, observacao, origem, chave_idempotencia
    ) values (
      p_empresa, v_mesa, p_cliente, p_conversa, p_nome_cliente, p_pessoas, v_periodo, p_observacao, p_origem, p_chave
    ) returning * into v_nova;
  exception
    when foreign_key_violation then
      return jsonb_build_object('resultado', 'invalido', 'motivo', 'dados de outra empresa');
    when unique_violation then
      select * into v_existente from public.reservas_mesa where empresa_id = p_empresa and chave_idempotencia = p_chave;
      return jsonb_build_object('resultado', 'existente', 'reserva', to_jsonb(v_existente));
  end;

  return jsonb_build_object('resultado', 'criado', 'reserva', to_jsonb(v_nova));
end $$;

-- Muda horário e/ou pessoas. Se p_cliente vier preenchido (WhatsApp), a reserva tem de ser dele.
create or replace function public.remarcar_reserva_mesa(
  p_empresa uuid,
  p_reserva uuid,
  p_cliente uuid,
  p_inicio timestamptz,
  p_pessoas integer default null,
  p_origem text default 'ia'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_atual public.reservas_mesa;
  v_nova public.reservas_mesa;
  v_duracao integer;
  v_periodo tstzrange;
  v_mesa uuid;
  v_pessoas integer;
  v_impedimento jsonb;
begin
  select * into v_atual from public.reservas_mesa where id = p_reserva and empresa_id = p_empresa for update;
  if not found or (p_cliente is not null and v_atual.cliente_id is distinct from p_cliente) then
    return jsonb_build_object('resultado', 'nao_encontrado');
  end if;
  if v_atual.status <> 'confirmada' then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'reserva não está ativa');
  end if;

  v_pessoas := coalesce(p_pessoas, v_atual.pessoas);
  select mesa_duracao_min into v_duracao from public.config_ia where empresa_id = p_empresa;
  v_periodo := tstzrange(p_inicio, p_inicio + make_interval(mins => coalesce(v_duracao, 120)), '[)');

  v_impedimento := public.mesa_impedimento(p_empresa, v_periodo, v_pessoas, p_origem);
  if v_impedimento is not null then
    return v_impedimento;
  end if;

  perform 1 from public.mesas where empresa_id = p_empresa order by id for update;
  v_mesa := public.mesa_livre(p_empresa, v_periodo, v_pessoas, v_atual.id);
  if v_mesa is null then
    return jsonb_build_object('resultado', 'lotado');
  end if;

  update public.reservas_mesa
     set periodo = v_periodo,
         pessoas = v_pessoas,
         mesa_id = v_mesa,
         google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
   where id = p_reserva
   returning * into v_nova;
  return jsonb_build_object('resultado', 'remarcado', 'reserva', to_jsonb(v_nova), 'anterior', to_jsonb(v_atual));
end $$;

create or replace function public.cancelar_reserva_mesa(
  p_empresa uuid,
  p_reserva uuid,
  p_cliente uuid,
  p_motivo text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_atual public.reservas_mesa;
  v_nova public.reservas_mesa;
begin
  select * into v_atual from public.reservas_mesa where id = p_reserva and empresa_id = p_empresa for update;
  if not found or (p_cliente is not null and v_atual.cliente_id is distinct from p_cliente) then
    return jsonb_build_object('resultado', 'nao_encontrado');
  end if;
  if v_atual.status = 'cancelada' then
    return jsonb_build_object('resultado', 'ja_cancelado', 'reserva', to_jsonb(v_atual));
  end if;
  update public.reservas_mesa
     set status = 'cancelada',
         cancelada_motivo = left(p_motivo, 200),
         google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
   where id = p_reserva
   returning * into v_nova;
  return jsonb_build_object('resultado', 'cancelado', 'reserva', to_jsonb(v_nova));
end $$;

-- Reservas de mesa na hora do lembrete (config_ia.lembrete_horas antes do horário).
create or replace function public.lembretes_de_mesa(p_limite integer default 50)
returns table (reserva_id uuid, empresa_id uuid, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.empresa_id, lower(r.periodo)
  from public.reservas_mesa r
  join public.config_ia c on c.empresa_id = r.empresa_id
  where r.status = 'confirmada'
    and r.cliente_id is not null
    and r.lembrete_enviado_em is null
    and r.lembrete_tentativas < 3
    and c.lembrete_ativo
    and lower(r.periodo) > now() + interval '1 hour'
    and lower(r.periodo) <= now() + make_interval(hours => c.lembrete_horas)
    and r.criado_em < now() - least(interval '3 hours', make_interval(hours => c.lembrete_horas) / 2)
  order by lower(r.periodo)
  limit least(greatest(p_limite, 1), 200)
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.mesa_livre(uuid, tstzrange, integer, uuid)',
    'public.mesa_impedimento(uuid, tstzrange, integer, text)',
    'public.criar_reserva_mesa(uuid, uuid, uuid, timestamptz, integer, text, text, text, text)',
    'public.remarcar_reserva_mesa(uuid, uuid, uuid, timestamptz, integer, text)',
    'public.cancelar_reserva_mesa(uuid, uuid, uuid, text)',
    'public.lembretes_de_mesa(integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
