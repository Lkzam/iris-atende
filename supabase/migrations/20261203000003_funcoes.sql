-- Funções de negócio que precisam ser atômicas no banco.
-- As de agendamento e da fila só podem ser chamadas pelo servidor (service_role).

-- Cria a empresa e coloca quem criou como dono. Chamada pelo painel no cadastro.
create or replace function public.criar_empresa(p_nome text, p_nicho text default 'salao')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_empresa uuid;
begin
  if auth.uid() is null then
    raise exception 'login necessário';
  end if;
  insert into public.empresas (nome, nicho) values (p_nome, coalesce(p_nicho, 'salao')) returning id into v_empresa;
  insert into public.membros (empresa_id, usuario_id, papel) values (v_empresa, auth.uid(), 'dono');
  insert into public.config_ia (empresa_id) values (v_empresa);
  return v_empresa;
end $$;
revoke all on function public.criar_empresa(text, text) from public;
grant execute on function public.criar_empresa(text, text) to authenticated;

-- Reserva um horário. Garantias:
--   * sobreposição: a exclusion constraint recusa (resultado 'conflito');
--   * idempotência: a mesma chave devolve o agendamento já criado (resultado 'existente');
--   * isolamento: profissional, serviço e cliente precisam ser da mesma empresa (FKs compostas).
create or replace function public.criar_agendamento(
  p_empresa uuid,
  p_profissional uuid,
  p_servico uuid,
  p_cliente uuid,
  p_conversa uuid,
  p_inicio timestamptz,
  p_fim timestamptz,
  p_chave text,
  p_origem text default 'ia',
  p_preco_centavos integer default null,
  p_observacao text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_existente public.agendamentos;
  v_novo public.agendamentos;
begin
  if p_fim <= p_inicio then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'fim antes do início');
  end if;

  select * into v_existente from public.agendamentos
   where empresa_id = p_empresa and chave_idempotencia = p_chave;
  if found then
    return jsonb_build_object('resultado', 'existente', 'agendamento', to_jsonb(v_existente));
  end if;

  if not exists (
    select 1 from public.profissional_servicos ps
    join public.profissionais p on p.id = ps.profissional_id
    join public.servicos s on s.id = ps.servico_id
    where ps.empresa_id = p_empresa and ps.profissional_id = p_profissional and ps.servico_id = p_servico
      and p.ativo and s.ativo
  ) then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'profissional não faz este serviço');
  end if;

  begin
    insert into public.agendamentos (
      empresa_id, profissional_id, servico_id, cliente_id, conversa_id, periodo,
      chave_idempotencia, origem, preco_centavos, observacao
    ) values (
      p_empresa, p_profissional, p_servico, p_cliente, p_conversa, tstzrange(p_inicio, p_fim, '[)'),
      p_chave, p_origem, p_preco_centavos, p_observacao
    ) returning * into v_novo;
  exception
    when exclusion_violation then
      return jsonb_build_object('resultado', 'conflito');
    when foreign_key_violation then
      -- cliente/serviço/profissional de outra empresa
      return jsonb_build_object('resultado', 'invalido', 'motivo', 'dados de outra empresa');
    when unique_violation then
      -- outra chamada com a mesma chave ganhou a corrida
      select * into v_existente from public.agendamentos
       where empresa_id = p_empresa and chave_idempotencia = p_chave;
      return jsonb_build_object('resultado', 'existente', 'agendamento', to_jsonb(v_existente));
  end;

  return jsonb_build_object('resultado', 'criado', 'agendamento', to_jsonb(v_novo));
end $$;

-- Remarca. Se p_cliente vier preenchido (pedido pelo WhatsApp), o agendamento tem de ser desse cliente.
create or replace function public.remarcar_agendamento(
  p_empresa uuid,
  p_agendamento uuid,
  p_cliente uuid,
  p_inicio timestamptz,
  p_fim timestamptz,
  p_profissional uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_atual public.agendamentos;
  v_novo public.agendamentos;
  v_prof uuid;
begin
  select * into v_atual from public.agendamentos
   where id = p_agendamento and empresa_id = p_empresa
   for update;
  if not found or (p_cliente is not null and v_atual.cliente_id <> p_cliente) then
    return jsonb_build_object('resultado', 'nao_encontrado');
  end if;
  if v_atual.status <> 'confirmado' then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'agendamento não está confirmado');
  end if;
  if p_fim <= p_inicio then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'fim antes do início');
  end if;

  v_prof := coalesce(p_profissional, v_atual.profissional_id);
  if not exists (
    select 1 from public.profissional_servicos
     where empresa_id = p_empresa and profissional_id = v_prof and servico_id = v_atual.servico_id
  ) then
    return jsonb_build_object('resultado', 'invalido', 'motivo', 'profissional não faz este serviço');
  end if;

  begin
    update public.agendamentos
       set periodo = tstzrange(p_inicio, p_fim, '[)'),
           profissional_id = v_prof,
           google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
     where id = p_agendamento
     returning * into v_novo;
  exception when exclusion_violation then
    return jsonb_build_object('resultado', 'conflito');
  end;

  return jsonb_build_object('resultado', 'remarcado', 'agendamento', to_jsonb(v_novo), 'anterior', to_jsonb(v_atual));
end $$;

create or replace function public.cancelar_agendamento(
  p_empresa uuid,
  p_agendamento uuid,
  p_cliente uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_atual public.agendamentos;
  v_novo public.agendamentos;
begin
  select * into v_atual from public.agendamentos
   where id = p_agendamento and empresa_id = p_empresa
   for update;
  if not found or (p_cliente is not null and v_atual.cliente_id <> p_cliente) then
    return jsonb_build_object('resultado', 'nao_encontrado');
  end if;
  if v_atual.status = 'cancelado' then
    return jsonb_build_object('resultado', 'ja_cancelado', 'agendamento', to_jsonb(v_atual));
  end if;
  update public.agendamentos
     set status = 'cancelado',
         google_sync = case when google_sync = 'nao_aplicavel' then 'nao_aplicavel' else 'pendente' end
   where id = p_agendamento
   returning * into v_novo;
  return jsonb_build_object('resultado', 'cancelado', 'agendamento', to_jsonb(v_novo));
end $$;

-- Trava da fila: só um worker processa cada conversa por vez. Devolve true se conseguiu a trava.
create or replace function public.reivindicar_conversa(p_conversa uuid, p_segundos integer default 120)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean;
begin
  update public.conversas
     set processando_ate = now() + make_interval(secs => p_segundos)
   where id = p_conversa
     and (processando_ate is null or processando_ate < now())
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;

create or replace function public.liberar_conversa(p_conversa uuid)
returns void
language sql security definer set search_path = public as $$
  update public.conversas set processando_ate = null where id = p_conversa
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.criar_agendamento(uuid, uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, integer, text)',
    'public.remarcar_agendamento(uuid, uuid, uuid, timestamptz, timestamptz, uuid)',
    'public.cancelar_agendamento(uuid, uuid, uuid)',
    'public.reivindicar_conversa(uuid, integer)',
    'public.liberar_conversa(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
