-- Esquema principal do Iris Atende.
-- Toda tabela de dados de cliente tem empresa_id: é a chave do isolamento entre empresas (RLS na migração 2).

create extension if not exists btree_gist;

-- Empresas e quem pode acessá-las --------------------------------------------------------------

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  nicho text not null default 'salao' check (nicho in ('salao', 'clinica_odontologica', 'outro')),
  fuso text not null default 'America/Sao_Paulo',
  endereco text,
  telefone_aviso text,          -- WhatsApp da empresa que recebe "FULANO marcado dia X"
  email_aviso text,
  criado_em timestamptz not null default now()
);

create table public.membros (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  papel text not null default 'dono' check (papel in ('dono', 'atendente')),
  criado_em timestamptz not null default now(),
  primary key (empresa_id, usuario_id)
);
create index membros_usuario_idx on public.membros (usuario_id);

-- Canal de WhatsApp: a empresa é identificada pelo canal que recebeu a mensagem, nunca pelo texto.
create table public.canais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tipo text not null default 'evolution' check (tipo in ('evolution', 'simulador')),
  instancia text not null unique,                 -- nome da instância na Evolution API
  webhook_token_hash text not null unique,        -- sha256 do segredo que vai na URL do webhook
  status text not null default 'desconectado',    -- desconectado | aguardando_qr | conectado
  numero text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index canais_empresa_idx on public.canais (empresa_id);

-- Catálogo: profissionais, serviços e horários ---------------------------------------------------

create table public.profissionais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  google_calendar_id text,       -- agenda própria no Google; vazio = agenda padrão da empresa
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id)
);

create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  descricao text,
  duracao_min integer not null check (duracao_min between 5 and 720),
  tipo_preco text not null default 'fixo' check (tipo_preco in ('fixo', 'a_partir_de', 'sob_orcamento')),
  preco_centavos integer check (preco_centavos is null or preco_centavos >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  check (tipo_preco = 'sob_orcamento' or preco_centavos is not null)
);

-- Quais serviços cada profissional faz (e, se quiser, com duração própria).
create table public.profissional_servicos (
  empresa_id uuid not null,
  profissional_id uuid not null,
  servico_id uuid not null,
  duracao_min integer check (duracao_min is null or duracao_min between 5 and 720),
  primary key (profissional_id, servico_id),
  foreign key (empresa_id, profissional_id) references public.profissionais (empresa_id, id) on delete cascade,
  foreign key (empresa_id, servico_id) references public.servicos (empresa_id, id) on delete cascade
);

-- Expediente semanal de cada profissional. dia_semana: 1 = segunda ... 7 = domingo (ISO).
create table public.horarios_trabalho (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  profissional_id uuid not null,
  dia_semana smallint not null check (dia_semana between 1 and 7),
  inicio time not null,
  fim time not null,
  check (fim > inicio),
  foreign key (empresa_id, profissional_id) references public.profissionais (empresa_id, id) on delete cascade
);
create index horarios_prof_idx on public.horarios_trabalho (profissional_id, dia_semana);

-- Folgas, feriados, almoço: profissional_id vazio = vale para a empresa toda.
create table public.bloqueios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  profissional_id uuid references public.profissionais (id) on delete cascade,
  periodo tstzrange not null check (not isempty(periodo)),
  motivo text,
  criado_em timestamptz not null default now()
);
create index bloqueios_empresa_idx on public.bloqueios using gist (empresa_id, periodo);

-- Clientes, conversas e mensagens ---------------------------------------------------------------

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  telefone text not null check (telefone ~ '^[0-9]{8,15}$'),
  nome text,
  criado_em timestamptz not null default now(),
  unique (empresa_id, telefone),
  unique (empresa_id, id)
);

-- Uma conversa por empresa + canal + telefone: é a chave da memória do agente.
create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  canal_id uuid not null references public.canais (id) on delete cascade,
  cliente_id uuid not null,
  modo text not null default 'ia' check (modo in ('ia', 'humano')),
  pausada_ate timestamptz,              -- atendente respondeu: a IA fica quieta até aqui
  processando_ate timestamptz,          -- trava do worker (só um processamento por conversa)
  aviso_automacao_enviado boolean not null default false,
  ultima_mensagem_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  unique (canal_id, cliente_id),
  foreign key (empresa_id, cliente_id) references public.clientes (empresa_id, id) on delete cascade
);
create index conversas_empresa_idx on public.conversas (empresa_id, ultima_mensagem_em desc);

create table public.mensagens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  conversa_id uuid not null references public.conversas (id) on delete cascade,
  canal_id uuid not null references public.canais (id) on delete cascade,
  direcao text not null check (direcao in ('entrada', 'saida')),
  autor text not null check (autor in ('cliente', 'ia', 'humano', 'sistema')),
  texto text not null,
  wa_message_id text,                   -- ID do WhatsApp: deduplicação
  status text not null default 'pendente'
    check (status in ('pendente', 'processada', 'ignorada', 'enviada', 'erro')),
  erro text,
  criado_em timestamptz not null default now()
);
create unique index mensagens_dedupe_idx on public.mensagens (canal_id, wa_message_id) where wa_message_id is not null;
create index mensagens_conversa_idx on public.mensagens (conversa_id, criado_em);
create index mensagens_pendentes_idx on public.mensagens (criado_em) where status = 'pendente' and direcao = 'entrada';

-- Agendamentos ---------------------------------------------------------------------------------

create table public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  profissional_id uuid not null,
  servico_id uuid not null,
  cliente_id uuid not null,
  conversa_id uuid references public.conversas (id) on delete set null,
  periodo tstzrange not null check (not isempty(periodo) and lower_inc(periodo) and not upper_inc(periodo)),
  status text not null default 'confirmado' check (status in ('confirmado', 'cancelado', 'concluido', 'faltou')),
  preco_centavos integer,
  observacao text,
  origem text not null default 'ia' check (origem in ('ia', 'painel', 'google')),
  chave_idempotencia text not null,
  google_event_id text,
  google_calendario text,               -- em qual agenda o evento foi gravado (para mover se trocar de profissional)
  google_sync text not null default 'pendente' check (google_sync in ('pendente', 'ok', 'erro', 'nao_aplicavel')),
  google_erro text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (empresa_id, chave_idempotencia),
  foreign key (empresa_id, profissional_id) references public.profissionais (empresa_id, id),
  foreign key (empresa_id, servico_id) references public.servicos (empresa_id, id),
  foreign key (empresa_id, cliente_id) references public.clientes (empresa_id, id) on delete cascade,
  -- Trava: o mesmo profissional nunca tem dois agendamentos confirmados que se sobrepõem.
  constraint agendamentos_sem_sobreposicao
    exclude using gist (profissional_id with =, periodo with &&) where (status = 'confirmado')
);
create index agendamentos_empresa_idx on public.agendamentos using gist (empresa_id, periodo);
create index agendamentos_cliente_idx on public.agendamentos (cliente_id);
create index agendamentos_sync_idx on public.agendamentos (criado_em) where google_sync in ('pendente', 'erro');

-- Avisos para a empresa (passo fixo do código depois de agendar), com status para reenvio.
create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  agendamento_id uuid references public.agendamentos (id) on delete cascade,
  tipo text not null check (tipo in ('agendamento_criado', 'agendamento_remarcado', 'agendamento_cancelado', 'atendente_solicitado')),
  canal text not null default 'whatsapp' check (canal in ('whatsapp', 'email')),
  destino text not null,
  texto text not null,
  status text not null default 'pendente' check (status in ('pendente', 'enviado', 'erro')),
  tentativas integer not null default 0,
  erro text,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz
);
create index notificacoes_pendentes_idx on public.notificacoes (criado_em) where status in ('pendente', 'erro');

-- Configuração da IA: campos guiados. O prompt de segurança fica no código e não é editável.
create table public.config_ia (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  nome_assistente text not null default 'Iris',
  tom text not null default 'Simpático, acolhedor e objetivo. Frases curtas, como no WhatsApp.',
  boas_vindas text not null default 'Olá! Sou a assistente virtual. Posso ver horários, preços e fazer o seu agendamento.',
  faq text not null default '',
  regras text not null default '',
  antecedencia_min_horas integer not null default 2 check (antecedencia_min_horas between 0 and 168),
  janela_dias integer not null default 30 check (janela_dias between 1 and 180),
  intervalo_slots_min integer not null default 30 check (intervalo_slots_min in (10, 15, 20, 30, 60)),
  ia_ativa boolean not null default false,       -- só responde clientes depois que a empresa publica
  atualizado_em timestamptz not null default now()
);

-- Google Agenda por empresa. Tokens cifrados no servidor (AES-256-GCM); ninguém do painel lê esta tabela.
create table public.integracoes_google (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  email text,
  refresh_token_cifrado text not null,
  access_token_cifrado text,
  expira_em timestamptz,
  calendario_padrao text not null default 'primary',
  conectado_em timestamptz not null default now()
);

-- atualizado_em automático
create or replace function public.tocar_atualizado_em() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

create trigger agendamentos_atualizado before update on public.agendamentos
  for each row execute function public.tocar_atualizado_em();
create trigger config_ia_atualizado before update on public.config_ia
  for each row execute function public.tocar_atualizado_em();
