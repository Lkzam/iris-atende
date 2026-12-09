# Iris Atende

**Atendente de WhatsApp com IA que agenda horários de verdade** para salões, clínicas odontológicas e outros negócios com agenda.
SaaS multiempresa: cada empresa conecta o próprio número por QR Code, cadastra serviços, profissionais e horários, e a IA
conversa com os clientes, consulta a disponibilidade, marca, remarca e cancela, pergunta a forma de pagamento, avisa a equipe
e grava no Google Agenda. Cada mensagem também é **classificada em JSON** (categoria, prioridade, assunto) e o que precisa de
uma pessoa vira **alerta no painel**.

> Em produção em [iris-atende.vercel.app](https://iris-atende.vercel.app), testado de ponta a ponta com WhatsApp real
> (Evolution API) e Google Agenda.

![Testar a IA: a resposta e a classificação em JSON da mensagem "fui cobrado duas vezes"](docs/img/simulador.png)

![Mapa do atendimento: o fluxo da conversa, com blocos editáveis pela empresa](docs/img/fluxo.png)

| Início (primeiros passos) | Conversas (IA ou atendente) |
| --- | --- |
| ![Início](docs/img/inicio.png) | ![Conversas](docs/img/conversas.png) |
| **Agenda** | **Serviços e preços** |
| ![Agenda](docs/img/agenda.png) | ![Serviços](docs/img/servicos.png) |
| **Profissionais e horários** | **Tela da equipe (TV/PC da recepção)** |
| ![Profissionais](docs/img/profissionais.png) | ![Equipe](docs/img/equipe.png) |
| **Alertas e assuntos (por prioridade)** | |
| ![Alertas](docs/img/alertas.png) | |

*Prints do sistema em uso; nomes e telefones de clientes foram tarjados.*

---

## O que o projeto mostra

| Área | Onde está |
| --- | --- |
| **APIs** | Webhook da Evolution (WhatsApp) com segredo por canal, API do Claude com *tool use*, OAuth + API do Google Agenda, varredura autenticada por cron |
| **IA** | Agente com ferramentas que leem e gravam a agenda, prompt de segurança fixo, classificador separado com saída JSON validada |
| **Banco de dados** | Postgres com RLS por empresa, agendamento atômico (constraint de exclusão + idempotência), grants por coluna |
| **Tratamento de erros** | Fila sem serviço extra, retentativa com espera crescente quando a IA cai, nenhuma mensagem se perde |
| **Avaliação** | 50 mensagens rotuladas à mão, métricas (acurácia, F1, matriz de confusão, alertas perdidos), comparação entre rodadas |
| **Regras de negócio** | Antecedência, prazo para remarcar/cancelar, pedir nome, forma de pagamento/Pix, limites anti-abuso, LGPD |

## Como funciona

```mermaid
flowchart LR
  C[Cliente no WhatsApp] --> E[Evolution API]
  E -->|webhook com segredo do canal| W["/api/webhooks/evolution/[token]"]
  W -->|grava a mensagem como pendente e responde 200| DB[(Postgres / Supabase)]
  W -->|"after()"| K[Worker]
  CR[pg_cron a cada minuto] --> V["/api/worker/varrer"] --> K
  K -->|em paralelo| A[Claude: agente com ferramentas]
  K -->|em paralelo| CL[Claude: classificador JSON]
  A -->|consultar / agendar / remarcar / cancelar| DB
  CL -->|categoria, prioridade, assunto| DB
  DB --> P[Painel: alertas, agenda, conversas]
  A --> G[Google Agenda]
  K -->|resposta| E
  K -->|aviso de novo horário| EQ[WhatsApp da empresa]
```

```mermaid
sequenceDiagram
  participant Cli as Cliente
  participant Wh as Webhook
  participant Db as Banco
  participant Wk as Worker
  participant IA as Claude
  Cli->>Wh: "quero marcar corte sexta"
  Wh->>Db: grava (status pendente, deduplicada)
  Wh-->>Cli: 200 OK (rápido)
  Wh->>Wk: after(): espera o cliente parar de digitar
  Wk->>Db: trava a conversa (reivindicar_conversa)
  par resposta
    Wk->>IA: histórico + ferramentas
    IA->>Db: consultar_disponibilidade / agendar (função atômica)
  and classificação
    Wk->>IA: classificar a mensagem (tool_choice forçado)
  end
  Wk->>Db: classificação + custo em uso_ia
  Wk->>Cli: resposta pelo WhatsApp
```

## Perguntas que o projeto responde

### Como a IA classifica um atendimento?

Toda mensagem nova passa por um **classificador separado do agente que responde** (`src/lib/agente/classificador.ts`).
Ele é obrigado a chamar uma ferramenta com schema *strict* (`tool_choice` forçado), então a saída é sempre um JSON neste formato:

```json
{
  "categoria": "financeiro",
  "prioridade": "alta",
  "assunto": "Cobrança em dobro no cartão",
  "precisa_humano": true
}
```

- O JSON é validado de novo com **zod** antes de ir para o banco. O banco também tem `check` nas categorias e prioridades:
  nada fora do formato é gravado.
- Fica na tabela `classificacoes`, com o modelo e a **versão do prompt** usados (para comparar depois).
- Se `precisa_humano` ou prioridade `alta`, vira **alerta**: aparece em *Alertas*, com contador no menu e uma faixa vermelha
  no topo de todas as páginas do painel. A lista vem **ordenada por prioridade** (coluna gerada `prioridade_peso`).
- A classificação roda **em paralelo** com a resposta e, se falhar, **não atrapalha o cliente**: a resposta sai do mesmo jeito.
- Categorias: agendamento, alteração, dúvida, financeiro, reclamação, urgência, outro (e "sistema" para alertas do próprio sistema).

### E se a IA cair por alguns minutos? O cliente perde a mensagem?

Não. A mensagem é **gravada no banco antes de qualquer chamada à IA** (o webhook só grava e responde 200). Ela só sai do estado
`pendente` quando é respondida. Quando a API da IA falha (fora do ar, sobrecarga 529, limite 429, sem crédito, timeout):

1. O worker separa **IA fora do ar** (rede, 529, 429, sem crédito: `ehFalhaDaIa` em `src/lib/atendimento/resiliencia.ts`)
   de **erro nosso** (ex.: 400 por uma ferramenta mal definida). Nos dois casos a mensagem fica guardada; o erro nosso
   vira alerta na hora, e as mensagens são respondidas sozinhas assim que a correção entra no ar.
2. A conversa guarda quantas vezes falhou e **quando tentar de novo**: 1, 2, 4, 8 e no máximo 15 minutos.
3. A varredura (a cada minuto, via pg_cron) respeita essa espera e tenta de novo sozinha.
4. Na 2ª falha seguida aparece um **alerta "IA fora do ar"** no painel, e a conversa mostra que as mensagens estão guardadas.
   A equipe pode responder na mão se for urgente.
5. Quando a IA volta, ela lê **todas** as mensagens acumuladas, responde de uma vez e **pede desculpas pela demora**
   (se passou de 5 minutos). O alerta fecha sozinho.
6. Depois de 24 h sem conseguir, a mensagem vai para a equipe responder (resposta automática de ontem não ajuda ninguém).

Tudo isso é coberto por testes (`tests/unit/resiliencia.test.ts`).

### Como saber se a IA está classificando certo?

Com dados, não com impressão. Em `evals/classificacao/casos.json` há **50 mensagens fictícias rotuladas à mão** (o gabarito),
incluindo casos difíceis: "sim" que só faz sentido com o contexto, mensagem que mistura dúvida e agendamento, dor de dente
pedindo horário (é urgência, não agendamento) e uma tentativa de manipular o classificador.

```bash
npm run eval        # precisa de ANTHROPIC_API_KEY no .env.local; custa alguns centavos
```

O executor (`evals/classificacao.eval.ts`) classifica as 50, compara com o gabarito e grava em `evals/resultados/`:

- acurácia de categoria, prioridade e "precisa de pessoa";
- precisão, revocação e F1 por categoria, e F1 macro;
- **revocação de alertas**: das mensagens que deveriam avisar a equipe, quantas avisaram (o erro mais caro é o alerta perdido);
- matriz de confusão e a lista de cada erro;
- custo e tempo da rodada.

Cada rodada é **comparada com a anterior** (ex.: `Acurácia da categoria | 94.0% (+6.0 p.p.)`). Para testar uma mudança, suba
`VERSAO_CLASSIFICADOR`, edite o prompt ou troque o modelo (`EVAL_MODEL=claude-sonnet-5-5 npm run eval`) e veja se os
números subiram. O teste falha se a revocação de alertas cair abaixo de 80%, então uma piora grosseira não passa despercebida.
As funções de métrica são puras e testadas (`tests/unit/metricas.test.ts`).

### Como a empresa recebe pelo Pix?

Opcional, por empresa, em *Mapa do atendimento → Forma de pagamento*. Ligado, a IA pergunta antes de agendar se o cliente
prefere **Pix agora pela conversa ou pagar no local**. Com Pix, ela manda a chave cadastrada (com o titular e o valor) e pede
o comprovante. A escolha fica no agendamento e aparece na agenda, no aviso à equipe e no evento do Google.
A IA **nunca confirma que recebeu um pagamento** (ela não vê a conta), e problema com cobrança vira alerta financeiro.
Sem chave cadastrada, o código não deixa a IA aceitar Pix.

### Como uma empresa não vê os dados da outra?

- A empresa vem do **canal** (segredo na URL do webhook, só o hash fica no banco), nunca do que o cliente escreve.
- **RLS** em todas as tabelas (`minhas_empresas()`), chaves estrangeiras compostas `(empresa_id, id)` para nada apontar para
  outra empresa, e grants por coluna (o painel só altera o que precisa).
- Testes de isolamento rodam num Postgres de verdade em memória (PGlite): `tests/db/seguranca.test.ts`.

### Dois clientes podem pegar o mesmo horário?

Não. O agendamento é uma função do banco (`criar_agendamento`) com **constraint de exclusão** por profissional
(`exclude using gist` sobre o período) e chave de idempotência. Nada de "checar e depois inserir" no código.

## Decisões de arquitetura

- **WhatsApp via Evolution API** (gratuita, QR Code), uma instância por empresa. Risco de bloqueio aceito; a API oficial da Meta fica para depois.
- **Fila sem serviço extra**: o webhook grava e `after()` processa; a varredura refaz o que ficou para trás.
- **Prompt de segurança fixo** (`src/lib/agente/prompt.ts`); a empresa só edita campos guiados, e as regras de fluxo
  (pedir nome, remarcar, cancelar, pagamento) são aplicadas **no código** e só descritas no prompt.
- **Aviso à empresa é passo fixo do código** (com status e reenvio), não depende da IA lembrar.
- **Painel é a fonte da verdade** do Google Agenda; eventos criados à mão no Google só bloqueiam horário.
- **LGPD**: aviso de atendimento automatizado na 1ª resposta; a IA não pede documentos nem dados de saúde; a tela da equipe
  mostra só o primeiro nome do cliente.
- **Custo por empresa**: cada chamada grava tokens e custo estimado (`uso_ia`); `/admin` mostra o gasto do mês.
- **Anti-abuso**: no máximo 30 respostas por conversa/hora e 40/hora no simulador.

## Stack

Next.js 16 (App Router, server actions) · TypeScript · Supabase (Postgres, Auth, RLS, pg_cron) · Claude Haiku 5.5
(`@anthropic-ai/sdk`) · Evolution API v2 · Google Calendar API · zod · Vitest + PGlite · Vercel.

## Testes

```bash
npm test            # testes de unidade e de banco (PGlite: Postgres em memória, não precisa de Supabase)
npm run eval        # avaliação do classificador com a IA de verdade
npx tsc --noEmit && npm run lint && npm run build
```

Cobrem: agendamento atômico e concorrência, isolamento entre empresas (RLS), validação do webhook, idempotência,
disponibilidade com fuso, regras de fluxo e de pagamento, prompt (injeção pelo texto da empresa), classificador com cliente
falso, retentativa quando a IA cai e as métricas da avaliação.

## Rodando localmente

```bash
npm install
cp .env.example .env.local   # preencha (nunca suba este arquivo)
npm test
npm run dev
```

## Colocando no ar

1. **Supabase**: crie o projeto e rode as migrações de `supabase/migrations/` **em ordem** (SQL Editor ou `supabase db push`).
   Em *Authentication → URL Configuration*, coloque a URL do app em *Site URL*.
2. **Evolution API v2** numa máquina com Docker e HTTPS, com `AUTHENTICATION_API_KEY` forte (`EVOLUTION_URL`, `EVOLUTION_API_KEY`).
   O app cria uma instância por empresa e configura o webhook sozinho. Use `CORS_ORIGIN=*` (a Vercel chama do servidor,
   sem cabeçalho Origin; quem protege é a API key) e o mesmo `DATABASE_CONNECTION_CLIENT_NAME` se trocar de servidor.
3. **Google Agenda (opcional)**: ative a Calendar API, crie o OAuth (*Aplicativo da Web*) com redirecionamento
   `https://SEU-APP/api/google/callback`. Em modo de teste o acesso expira em 7 dias: publique o app para clientes reais.
4. **Vercel**: importe o repositório e cadastre as variáveis do `.env.example`.
5. **Varredura a cada minuto (obrigatória)** com o pg_cron do Supabase:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('iris-varrer', '* * * * *', $$
  select net.http_get(
    url := 'https://SEU-APP/api/worker/varrer',
    headers := jsonb_build_object('Authorization', 'Bearer SEU_CRON_SECRET')
  ) $$);
```

Passo a passo completo: `docs/O-QUE-VOCE-PRECISA-FAZER.md`. Segurança: `docs/SEGURANCA.md`.

## Estrutura

```
src/app/api/webhooks/evolution/[token]  entrada do WhatsApp
src/app/api/worker/varrer               varredura (cron)
src/app/painel/*                        painel da empresa (alertas, conversas, agenda, fluxo, simulador...)
src/app/equipe                          tela da equipe para TV/PC
src/lib/agente/                         prompt fixo, ferramentas, loop do Claude e classificador
src/lib/atendimento/                    worker, resiliência, regras de fluxo, operações de agenda, avisos, Google
src/lib/avaliacao/metricas.ts           métricas da avaliação
evals/                                  50 casos rotulados, executor e resultados
supabase/migrations/                    esquema, RLS e funções atômicas
tests/                                  unidade e banco (PGlite)
```

O [ZapFlow](https://github.com/matheusmongarde/zapflow) (MIT) serviu de referência para o debounce de mensagens, o modo
humano/IA por conversa e o formato do webhook da Evolution. O resto foi escrito para multiempresa e agendamento.
