-- Lembrete antes do horário, aviso de WhatsApp caído e vários logins por empresa.
-- Pode ser rodada de novo sem erro.

-- 1) Lembrete: a empresa liga/desliga e escolhe quantas horas antes ------------------------------
alter table public.config_ia
  add column if not exists lembrete_ativo boolean not null default true,
  add column if not exists lembrete_horas integer not null default 24;
alter table public.config_ia drop constraint if exists config_ia_lembrete_horas_check;
alter table public.config_ia add constraint config_ia_lembrete_horas_check check (lembrete_horas in (2, 12, 24, 48));
grant update (lembrete_ativo, lembrete_horas) on public.config_ia to authenticated;

alter table public.agendamentos
  add column if not exists lembrete_enviado_em timestamptz,
  add column if not exists lembrete_tentativas integer not null default 0,
  add column if not exists lembrete_erro text,
  add column if not exists cliente_confirmou_em timestamptz;
create index if not exists agendamentos_lembrete_idx on public.agendamentos (lower(periodo))
  where status = 'confirmado' and lembrete_enviado_em is null;

-- Remarcou (o período mudou): o lembrete e a confirmação do horário antigo não valem para o novo.
create or replace function public.agendamentos_zera_lembrete() returns trigger
language plpgsql as $$
begin
  if new.periodo is distinct from old.periodo then
    new.lembrete_enviado_em := null;
    new.lembrete_tentativas := 0;
    new.lembrete_erro := null;
    new.cliente_confirmou_em := null;
  end if;
  return new;
end $$;
drop trigger if exists agendamentos_zera_lembrete on public.agendamentos;
create trigger agendamentos_zera_lembrete before update of periodo on public.agendamentos
  for each row execute function public.agendamentos_zera_lembrete();

-- Quem está na hora de receber o lembrete. Regras:
--  - horário entre 1 h e lembrete_horas à frente;
--  - agendado há algum tempo (quem marcou agora não precisa de lembrete logo em seguida);
--  - no máximo 3 tentativas de envio.
create or replace function public.lembretes_a_enviar(p_limite integer default 50)
returns table (agendamento_id uuid, empresa_id uuid, inicio timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.empresa_id, lower(a.periodo)
  from public.agendamentos a
  join public.config_ia c on c.empresa_id = a.empresa_id
  where a.status = 'confirmado'
    and a.lembrete_enviado_em is null
    and a.lembrete_tentativas < 3
    and c.lembrete_ativo
    and lower(a.periodo) > now() + interval '1 hour'
    and lower(a.periodo) <= now() + make_interval(hours => c.lembrete_horas)
    and a.criado_em < now() - least(interval '3 hours', make_interval(hours => c.lembrete_horas) / 2)
  order by lower(a.periodo)
  limit least(greatest(p_limite, 1), 200)
$$;
revoke all on function public.lembretes_a_enviar(integer) from public, anon, authenticated;
grant execute on function public.lembretes_a_enviar(integer) to service_role;

-- O lembrete entra no histórico da conversa com autor próprio (a IA vê o que foi lembrado).
alter table public.mensagens drop constraint if exists mensagens_autor_check;
alter table public.mensagens add constraint mensagens_autor_check
  check (autor in ('cliente', 'ia', 'humano', 'sistema', 'lembrete'));

-- 2) WhatsApp caído: quando caiu e se a empresa já foi avisada por e-mail ---------------------------
alter table public.canais
  add column if not exists desconectado_em timestamptz,
  add column if not exists queda_avisada_em timestamptz;
