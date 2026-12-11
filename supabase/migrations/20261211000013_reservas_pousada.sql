-- Reservas por diária (pousada): tipos de quarto com quantidade e reservas que contam vaga por noite.
-- Uma reserva de 12 a 14 ocupa as noites de 12 e 13 (a saída não conta). Lotou uma noite = não reserva.
-- Pode ser rodada de novo sem erro.

-- 1) Nicho novo ----------------------------------------------------------------------------------
alter table public.empresas drop constraint if exists empresas_nicho_check;
alter table public.empresas add constraint empresas_nicho_check
  check (nicho in ('salao', 'clinica_odontologica', 'pousada', 'outro'));

-- 2) Regras da hospedagem (a empresa edita no painel; o código e o banco aplicam) -----------------
alter table public.config_ia
  add column if not exists reserva_checkin time not null default '14:00',
  add column if not exists reserva_checkout time not null default '12:00',
  add column if not exists reserva_min_noites integer not null default 1,
  add column if not exists reserva_max_noites integer not null default 30,
  add column if not exists reserva_sinal_pct integer not null default 0,
  add column if not exists reserva_sinal_prazo_horas integer not null default 24;
alter table public.config_ia drop constraint if exists config_ia_reserva_noites_check;
alter table public.config_ia add constraint config_ia_reserva_noites_check
  check (reserva_min_noites between 1 and 30 and reserva_max_noites between reserva_min_noites and 90);
alter table public.config_ia drop constraint if exists config_ia_reserva_sinal_check;
alter table public.config_ia add constraint config_ia_reserva_sinal_check
  check (reserva_sinal_pct between 0 and 100 and reserva_sinal_prazo_horas between 1 and 168);
grant update (
  reserva_checkin, reserva_checkout, reserva_min_noites, reserva_max_noites, reserva_sinal_pct, reserva_sinal_prazo_horas
) on public.config_ia to authenticated;

-- 3) Tipos de quarto -------------------------------------------------------------------------------
create table if not exists public.quartos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  descricao text check (descricao is null or length(descricao) <= 600),
  quantidade integer not null check (quantidade between 1 and 500),     -- quantos quartos desse tipo existem
  hospedes_max integer not null default 2 check (hospedes_max between 1 and 30),
  diaria_centavos integer not null check (diaria_centavos between 0 and 10000000),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id)
);
create index if not exists quartos_empresa_idx on public.quartos (empresa_id);
alter table public.quartos enable row level security;
drop policy if exists quartos_membros on public.quartos;
create policy quartos_membros on public.quartos for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
revoke all on public.quartos from anon;

-- 4) Reservas ----------------------------------------------------------------------------------------
create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  quarto_id uuid not null,
  cliente_id uuid,                                  -- vazio em reserva manual sem WhatsApp (ex.: veio do Booking)
  conversa_id uuid references public.conversas (id) on delete set null,
  nome_hospede text check (nome_hospede is null or length(nome_hospede) <= 120),
  entrada date not null,
  saida date not null,
  hospedes integer not null default 1 check (hospedes between 1 and 30),
  -- aguardando_sinal também segura a vaga, até o prazo do sinal (sinal_prazo)
  status text not null default 'confirmada'
    check (status in ('aguardando_sinal', 'confirmada', 'cancelada', 'concluida', 'nao_compareceu')),
  valor_centavos integer not null default 0 check (valor_centavos >= 0),
  sinal_centavos integer not null default 0 check (sinal_centavos >= 0),
  sinal_prazo timestamptz,
  forma_pagamento text check (forma_pagamento in ('pix', 'presencial')),
  pagamento_confirmado_em timestamptz,
  pagamento_confirmado_por uuid references auth.users (id) on delete set null,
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
  check (saida > entrada),
  check (saida - entrada <= 90),
  unique (empresa_id, chave_idempotencia),
  foreign key (empresa_id, quarto_id) references public.quartos (empresa_id, id),
  foreign key (empresa_id, cliente_id) references public.clientes (empresa_id, id) on delete cascade
);
create index if not exists reservas_empresa_idx on public.reservas (empresa_id, entrada);
create index if not exists reservas_ocupando_idx on public.reservas (quarto_id, entrada, saida)
  where status in ('aguardando_sinal', 'confirmada');
create index if not exists reservas_cliente_idx on public.reservas (cliente_id);
create index if not exists reservas_sync_idx on public.reservas (atualizado_em) where google_sync in ('pendente', 'erro');
create index if not exists reservas_sinal_idx on public.reservas (sinal_prazo) where status = 'aguardando_sinal';

drop trigger if exists reservas_atualizado on public.reservas;
create trigger reservas_atualizado before update on public.reservas
  for each row execute function public.tocar_atualizado_em();

-- Mudou a data de entrada: o lembrete e a confirmação antigos não valem mais.
create or replace function public.reservas_zera_lembrete() returns trigger
language plpgsql as $$
begin
  if new.entrada is distinct from old.entrada then
    new.lembrete_enviado_em := null;
    new.lembrete_tentativas := 0;
    new.lembrete_erro := null;
    new.cliente_confirmou_em := null;
  end if;
  return new;
end $$;
drop trigger if exists reservas_zera_lembrete on public.reservas;
create trigger reservas_zera_lembrete before update of entrada on public.reservas
  for each row execute function public.reservas_zera_lembrete();

-- Painel lê; só o servidor escreve (cria pela função com trava, confere o Pix, cancela).
alter table public.reservas enable row level security;
drop policy if exists reservas_leitura on public.reservas;
create policy reservas_leitura on public.reservas for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
revoke all on public.reservas from anon, authenticated;
grant select on public.reservas to authenticated;

-- Avisos de reserva para a empresa.
alter table public.notificacoes add column if not exists reserva_id uuid references public.reservas (id) on delete cascade;
alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'agendamento_criado', 'agendamento_remarcado', 'agendamento_cancelado', 'atendente_solicitado',
  'reserva_criada', 'reserva_remarcada', 'reserva_cancelada'
));

-- 5) Funções (só o servidor chama) ----------------------------------------------------------------

-- Noites lotadas do tipo de quarto entre entrada (inclusive) e saída (exclusive). p_ignorar: a própria reserva
-- numa remarcação. Chamar só com o tipo de quarto travado (for update), senão duas reservas passam juntas.
create or replace function public.reserva_noites_lotadas(p_quarto uuid, p_entrada date, p_saida date, p_ignorar uuid)
returns date[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(n.noite order by n.noite), '{}')
  from (select d::date as noite from generate_series(p_entrada::timestamp, (p_saida - 1)::timestamp, interval '1 day') d) n
  where (
    select count(*) from public.reservas r
     where r.quarto_id = p_quarto
       and r.status in ('aguardando_sinal', 'confirmada')
       and r.entrada <= n.noite and r.saida > n.noite
       and r.id is distinct from p_ignorar
  ) >= (select q.quantidade from public.quartos q where q.id = p_quarto)
$$;

-- Cria a reserva. Garantias:
--   * capacidade: trava o tipo de quarto e confere cada noite (resultado 'lotado' com as noites cheias);
--   * idempotência: a mesma chave devolve a reserva já criada ('existente');
--   * isolamento: quarto e cliente precisam ser da mesma empresa (FKs compostas).
create or replace function public.criar_reserva(
  p_empresa uuid,
  p_quarto uuid,
  p_cliente uuid,
  p_conversa uuid,
  p_entrada date,
  p_saida date,
  p_hospedes integer,
  p_chave text,
  p_origem text default 'ia',
  p_status text default 'confirmada',
  p_valor_centavos integer default 0,
  p_sinal_centavos integer default 0,
  p_sinal_prazo timestamptz default null,
  p_forma_pagamento text default null,
  p_nome_hospede text default null,
  p_observacao text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_quarto public.quartos;
  v_existente public.reservas;
  v_nova public.reservas;
  v_lotadas date[];
begin
  if p_saida <= p_entrada then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'a saída precisa ser depois da entrada');
  end if;
  if p_status not in ('confirmada', 'aguardando_sinal') then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'situação inicial inválida');
  end if;

  select * into v_existente from public.reservas where empresa_id = p_empresa and chave_idempotencia = p_chave;
  if found then
    return jsonb_build_object('resultado', 'existente', 'reserva', to_jsonb(v_existente));
  end if;

  -- Trava: uma reserva por vez para este tipo de quarto (a contagem abaixo fica correta).
  select * into v_quarto from public.quartos where id = p_quarto and empresa_id = p_empresa for update;
  if not found or not v_quarto.ativo then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'tipo de quarto não encontrado');
  end if;
  if p_hospedes > v_quarto.hospedes_max then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'mais hóspedes do que o quarto comporta');
  end if;

  -- Outra chamada com a mesma chave pode ter terminado enquanto esperávamos a trava.
  select * into v_existente from public.reservas where empresa_id = p_empresa and chave_idempotencia = p_chave;
  if found then
    return jsonb_build_object('resultado', 'existente', 'reserva', to_jsonb(v_existente));
  end if;

  v_lotadas := public.reserva_noites_lotadas(p_quarto, p_entrada, p_saida, null);
  if cardinality(v_lotadas) > 0 then
    return jsonb_build_object('resultado', 'lotado', 'noites', to_jsonb(v_lotadas));
  end if;

  begin
    insert into public.reservas (
      empresa_id, quarto_id, cliente_id, conversa_id, entrada, saida, hospedes, status, valor_centavos,
      sinal_centavos, sinal_prazo, forma_pagamento, nome_hospede, observacao, origem, chave_idempotencia
    ) values (
      p_empresa, p_quarto, p_cliente, p_conversa, p_entrada, p_saida, p_hospedes, p_status, coalesce(p_valor_centavos, 0),
      coalesce(p_sinal_centavos, 0), p_sinal_prazo, p_forma_pagamento, p_nome_hospede, p_observacao, p_origem, p_chave
    ) returning * into v_nova;
  exception
    when foreign_key_violation then
      return jsonb_build_object('resultado', 'invalido', 'motivo', 'dados de outra empresa');
    when unique_violation then
      select * into v_existente from public.reservas where empresa_id = p_empresa and chave_idempotencia = p_chave;
      return jsonb_build_object('resultado', 'existente', 'reserva', to_jsonb(v_existente));
  end;

  return jsonb_build_object('resultado', 'criado', 'reserva', to_jsonb(v_nova));
end $$;

-- Muda datas, tipo de quarto ou hóspedes. Se p_cliente vier preenchido (WhatsApp), a reserva tem de ser dele.
create or replace function public.remarcar_reserva(
  p_empresa uuid,
  p_reserva uuid,
  p_cliente uuid,
  p_entrada date,
  p_saida date,
  p_quarto uuid default null,
  p_hospedes integer default null,
  p_valor_centavos integer default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_atual public.reservas;
  v_nova public.reservas;
  v_quarto public.quartos;
  v_lotadas date[];
begin
  select * into v_atual from public.reservas where id = p_reserva and empresa_id = p_empresa for update;
  if not found or (p_cliente is not null and v_atual.cliente_id is distinct from p_cliente) then
    return jsonb_build_object('resultado', 'nao_encontrado');
  end if;
  if v_atual.status not in ('aguardando_sinal', 'confirmada') then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'reserva não está ativa');
  end if;
  if p_saida <= p_entrada then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'a saída precisa ser depois da entrada');
  end if;

  select * into v_quarto from public.quartos
   where id = coalesce(p_quarto, v_atual.quarto_id) and empresa_id = p_empresa
   for update;
  if not found or not v_quarto.ativo then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'tipo de quarto não encontrado');
  end if;
  if coalesce(p_hospedes, v_atual.hospedes) > v_quarto.hospedes_max then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'mais hóspedes do que o quarto comporta');
  end if;

  v_lotadas := public.reserva_noites_lotadas(v_quarto.id, p_entrada, p_saida, v_atual.id);
  if cardinality(v_lotadas) > 0 then
    return jsonb_build_object('resultado', 'lotado', 'noites', to_jsonb(v_lotadas));
  end if;

  update public.reservas
     set entrada = p_entrada,
         saida = p_saida,
         quarto_id = v_quarto.id,
         hospedes = coalesce(p_hospedes, hospedes),
         valor_centavos = coalesce(p_valor_centavos, valor_centavos),
         google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
   where id = p_reserva
   returning * into v_nova;
  return jsonb_build_object('resultado', 'remarcado', 'reserva', to_jsonb(v_nova), 'anterior', to_jsonb(v_atual));
end $$;

create or replace function public.cancelar_reserva(
  p_empresa uuid,
  p_reserva uuid,
  p_cliente uuid,
  p_motivo text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_atual public.reservas;
  v_nova public.reservas;
begin
  select * into v_atual from public.reservas where id = p_reserva and empresa_id = p_empresa for update;
  if not found or (p_cliente is not null and v_atual.cliente_id is distinct from p_cliente) then
    return jsonb_build_object('resultado', 'nao_encontrado');
  end if;
  if v_atual.status = 'cancelada' then
    return jsonb_build_object('resultado', 'ja_cancelado', 'reserva', to_jsonb(v_atual));
  end if;
  update public.reservas
     set status = 'cancelada',
         cancelada_motivo = left(p_motivo, 200),
         google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
   where id = p_reserva
   returning * into v_nova;
  return jsonb_build_object('resultado', 'cancelado', 'reserva', to_jsonb(v_nova));
end $$;

-- Sinal não pago no prazo: cancela e libera a vaga. Devolve as canceladas (a varredura avisa a empresa).
create or replace function public.expirar_sinais(p_limite integer default 50)
returns setof public.reservas
language sql security definer set search_path = public as $$
  update public.reservas
     set status = 'cancelada',
         cancelada_motivo = 'sinal não pago no prazo',
         google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
   where id in (
     select id from public.reservas
      where status = 'aguardando_sinal' and sinal_prazo is not null and sinal_prazo < now()
      order by sinal_prazo
      limit least(greatest(p_limite, 1), 200)
      for update skip locked
   )
  returning *
$$;

-- Reservas na hora do lembrete (lembrete_horas antes do check-in, no fuso da empresa).
create or replace function public.lembretes_de_reserva(p_limite integer default 50)
returns table (reserva_id uuid, empresa_id uuid, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.empresa_id, x.inicio
  from public.reservas r
  join public.config_ia c on c.empresa_id = r.empresa_id
  join public.empresas e on e.id = r.empresa_id
  cross join lateral (select ((r.entrada + c.reserva_checkin) at time zone e.fuso) as inicio) x
  where r.status = 'confirmada'
    and r.cliente_id is not null
    and r.lembrete_enviado_em is null
    and r.lembrete_tentativas < 3
    and c.lembrete_ativo
    and x.inicio > now() + interval '1 hour'
    and x.inicio <= now() + make_interval(hours => c.lembrete_horas)
    and r.criado_em < now() - least(interval '3 hours', make_interval(hours => c.lembrete_horas) / 2)
  order by x.inicio
  limit least(greatest(p_limite, 1), 200)
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.reserva_noites_lotadas(uuid, date, date, uuid)',
    'public.criar_reserva(uuid, uuid, uuid, uuid, date, date, integer, text, text, text, integer, integer, timestamptz, text, text, text)',
    'public.remarcar_reserva(uuid, uuid, uuid, date, date, uuid, integer, integer)',
    'public.cancelar_reserva(uuid, uuid, uuid, text)',
    'public.expirar_sinais(integer)',
    'public.lembretes_de_reserva(integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
