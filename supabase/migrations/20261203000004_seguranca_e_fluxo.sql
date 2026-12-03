-- Endurecimento (revisão de segurança) e opções de fluxo do atendimento.

-- 1) Chaves estrangeiras compostas: uma linha nunca aponta para registro de outra empresa,
--    mesmo que alguém descubra o UUID. (Antes só checavam o id.)
alter table public.canais add constraint canais_empresa_id_uk unique (empresa_id, id);
alter table public.conversas add constraint conversas_empresa_id_uk unique (empresa_id, id);

alter table public.conversas drop constraint conversas_canal_id_fkey;
alter table public.conversas add constraint conversas_canal_fk
  foreign key (empresa_id, canal_id) references public.canais (empresa_id, id) on delete cascade;

alter table public.mensagens drop constraint mensagens_conversa_id_fkey;
alter table public.mensagens add constraint mensagens_conversa_fk
  foreign key (empresa_id, conversa_id) references public.conversas (empresa_id, id) on delete cascade;
alter table public.mensagens drop constraint mensagens_canal_id_fkey;
alter table public.mensagens add constraint mensagens_canal_fk
  foreign key (empresa_id, canal_id) references public.canais (empresa_id, id) on delete cascade;

alter table public.bloqueios drop constraint bloqueios_profissional_id_fkey;
alter table public.bloqueios add constraint bloqueios_profissional_fk
  foreign key (empresa_id, profissional_id) references public.profissionais (empresa_id, id) on delete cascade;

-- 2) Opções de fluxo editáveis pela empresa (aplicadas no código, não só no prompt).
alter table public.config_ia
  add column ia_pode_remarcar boolean not null default true,
  add column ia_pode_cancelar boolean not null default true,
  -- remarcar/cancelar pela IA só até X horas antes; depois disso a conversa vai para a equipe
  add column antecedencia_alteracao_horas integer not null default 0 check (antecedencia_alteracao_horas between 0 and 168),
  add column pedir_nome boolean not null default true;

-- 3) O painel só altera as colunas que precisa (RLS diz QUAIS linhas; o grant diz QUAIS colunas).
--    Ex.: membro não consegue trocar o canal de uma conversa nem a trava do worker.
revoke update on public.conversas from authenticated, anon;
grant update (modo, pausada_ate) on public.conversas to authenticated;

revoke update on public.empresas from authenticated, anon;
grant update (nome, endereco, fuso, telefone_aviso, email_aviso) on public.empresas to authenticated;

revoke insert, update on public.config_ia from authenticated, anon;  -- linha criada por criar_empresa
grant update (
  nome_assistente, tom, boas_vindas, faq, regras, antecedencia_min_horas, janela_dias, intervalo_slots_min, ia_ativa,
  ia_pode_remarcar, ia_pode_cancelar, antecedencia_alteracao_horas, pedir_nome
) on public.config_ia to authenticated;

-- anon (visitante sem login) não precisa de nada nas tabelas.
revoke all on all tables in schema public from anon;

-- 4) Limite anti-abuso: respostas da IA por conversa na última hora (conta mensagens enviadas pela IA).
create index mensagens_ia_recentes_idx on public.mensagens (conversa_id, criado_em) where autor = 'ia';
