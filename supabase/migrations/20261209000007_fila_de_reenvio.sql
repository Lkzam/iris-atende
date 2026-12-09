-- Fila de reenvio: resposta da IA que ficou pronta mas não saiu pelo WhatsApp (caiu, estava reconectando).
-- A mensagem continua 'pendente' e a varredura reenvia o mesmo texto, sem chamar a IA de novo
-- (src/lib/atendimento/reenvio.ts). Idempotente: pode rodar de novo sem erro.

alter table public.mensagens add column if not exists envio_tentativas int not null default 0;
alter table public.mensagens add column if not exists ultimo_envio_em timestamptz;   -- reconhece o eco do reenvio
alter table public.mensagens add column if not exists proximo_envio_em timestamptz;  -- null = fora da fila

create index if not exists mensagens_reenvio_idx on public.mensagens (proximo_envio_em)
  where direcao = 'saida' and status = 'pendente' and proximo_envio_em is not null;
