# Iris Atende

Atendente de WhatsApp com IA que **agenda horários de verdade** para salões, clínicas e outros negócios com agenda.
Multiempresa: cada empresa conecta o próprio número (QR Code), cadastra serviços, preços, profissionais e horários,
e a IA responde os clientes, consulta a disponibilidade, marca, remarca e cancela, avisa a empresa e grava no Google Agenda.

## Como funciona

```
Cliente (WhatsApp) ──► Evolution API (VM) ──► /api/webhooks/evolution/<segredo-do-canal>
                                                 │ grava a mensagem (deduplicada) e responde 200
                                                 ▼
                                    after(): espera o cliente parar de digitar
                                                 ▼
                         worker: trava a conversa ► Claude com ferramentas ► envia a resposta
                                                 │
                ferramentas ► Postgres (agendamento atômico, sem sobreposição) ► Google Agenda ► aviso à empresa
                                                 ▲
             /api/worker/varrer (a cada minuto): refaz o que falhou (mensagem sem resposta, aviso, Google)
```

Decisões importantes:

- **A empresa é identificada pelo canal** (segredo na URL do webhook, só o hash fica no banco), nunca por algo que o cliente escreve.
- **Dois agendamentos nunca se sobrepõem**: `exclude using gist` no Postgres + chave de idempotência. A IA não consegue marcar duas vezes nem em cima de outro.
- **Prompt de segurança fixo** (`src/lib/agente/prompt.ts`). A empresa só edita campos guiados (tom, boas-vindas, FAQ, regras).
- **Aviso à empresa é passo fixo do código**, com status e reenvio, não depende da IA lembrar.
- **Painel é a fonte da verdade.** Eventos criados à mão no Google bloqueiam horário; mudanças feitas no Google em eventos do sistema não voltam para o painel.
- **LGPD**: a primeira resposta avisa que o atendimento é automatizado; a IA não pede dados de saúde nem documentos.
- **Atendente humano**: se alguém responde pelo celular, a IA fica quieta na conversa por 12 h. No painel dá para assumir/devolver.

## Stack

Next.js 16 (App Router) · Supabase (Postgres, Auth, RLS) · Claude (`@anthropic-ai/sdk`) · Evolution API v2 · Google Calendar API · Vitest + PGlite.

## Rodando localmente

```bash
npm install
cp .env.example .env.local   # preencha
npm test                     # 84 testes (banco em memória, não precisa de Supabase)
npm run dev
```

## Colocando no ar

### 1. Supabase

1. Crie um projeto em supabase.com.
2. Rode as migrações **em ordem** (SQL Editor ou `supabase db push`):
   `supabase/migrations/20261203000001_esquema.sql`, `..._rls.sql`, `..._funcoes.sql`, `..._seguranca_e_fluxo.sql`, `..._uso_ia.sql`.
3. Authentication → URL Configuration: coloque a URL do app em *Site URL*.
4. Copie URL, anon key e service_role key para as variáveis de ambiente.

### 2. Evolution API (WhatsApp, gratuita)

Instale a **Evolution API v2** numa VM com Docker seguindo o guia oficial (doc.evolution-api.com), com HTTPS e uma
`AUTHENTICATION_API_KEY` forte. Essa chave vai em `EVOLUTION_API_KEY` e a URL pública em `EVOLUTION_URL`.
O app cria uma instância por empresa e configura o webhook sozinho (tela *WhatsApp e Google*).

> Confira os endpoints em `src/lib/whatsapp/evolution.ts` contra a versão instalada
> (`/instance/create`, `/instance/connect`, `/instance/connectionState`, `/instance/logout`, `/webhook/set`, `/message/sendText`).
> Evolution usa WhatsApp Web não oficial: existe risco de bloqueio do número. Para produção grande, o caminho é a API oficial da Meta.

### 3. Google Agenda (opcional)

1. console.cloud.google.com → novo projeto → ative a **Google Calendar API**.
2. Tela de consentimento OAuth (externo) com os escopos `calendar.events`, `calendar.calendarlist.readonly` e `userinfo.email`.
3. Credenciais → ID do cliente OAuth → *Aplicativo da Web* → URI de redirecionamento: `https://SEU-APP/api/google/callback`.
4. Em modo de teste o Google expira o acesso em 7 dias; para clientes reais publique o app (passa por verificação).

### 4. Deploy (Vercel)

1. Importe o repositório na Vercel e cadastre as variáveis do `.env.example`.
2. As rotas do webhook e da varredura usam `maxDuration` de 120 s e 300 s (precisa do Fluid Compute, padrão na Vercel).

### 5. Varredura a cada minuto (obrigatória)

Ela responde mensagens que ficaram para trás, reenvia avisos e sincroniza o Google. A Vercel Hobby só tem cron diário,
então use o **pg_cron do Supabase** (SQL Editor):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'iris-varrer',
  '* * * * *',
  $$ select net.http_get(
       url := 'https://SEU-APP/api/worker/varrer',
       headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
     ) $$
);
```

(Para não deixar o segredo no SQL, guarde-o no Supabase Vault e leia com `vault.decrypted_secrets`.)

## Uso

1. Crie a conta em `/entrar` e a empresa (escolha o nicho: já vem com serviços e horários de exemplo).
2. Ajuste **Serviços**, **Profissionais e horários** e **Dados da empresa** (WhatsApp que recebe os avisos).
3. **Testar a IA**: converse como cliente; nada é gravado.
4. **WhatsApp e Google**: leia o QR Code com o celular da empresa e (opcional) conecte o Google.
5. **Comportamento da IA** → *Ligar IA*.

## Estrutura

```
src/app/api/webhooks/evolution/[token]  entrada do WhatsApp
src/app/api/worker/varrer               varredura (cron)
src/app/api/google/*                    OAuth do Google
src/app/painel/*                        painel da empresa
src/lib/agente/*                        prompt fixo, ferramentas e loop do Claude
src/lib/atendimento/*                   entrada, worker, operações de agenda, avisos, Google sync
src/lib/agenda/disponibilidade.ts       cálculo de horários livres (fuso da empresa)
supabase/migrations/*                   esquema, RLS e funções atômicas
tests/                                  testes (PGlite: Postgres em memória)
```

Partes reaproveitadas como referência do [ZapFlow](https://github.com/matheusmongarde/zapflow) (MIT): ideia do debounce
de mensagens, modo humano/IA por conversa e formato do webhook da Evolution. O resto foi escrito para multiempresa e agendamento.
