@AGENTS.md

# Iris Atende: contexto do projeto

SaaS multiempresa de atendimento por WhatsApp com IA que agenda horários (salões, clínicas odontológicas, outros).
Responder sempre em pt-BR. Visão geral e setup no `README.md`.

## Decisões já tomadas (não reabrir sem motivo)

- **WhatsApp via Evolution API v2 (QR Code, gratuita)**, uma instância por empresa usando o número da própria empresa.
  O usuário aceitou o risco de bloqueio. Meta Cloud API fica para depois, se precisar.
- **Stack**: Next.js 16 (App Router, `proxy.ts` no lugar de middleware, `cacheComponents` desligado) + Supabase + Claude (padrão `claude-haiku-5-5` por custo, env `ANTHROPIC_MODEL`; Sonnet/Opus se faltar qualidade).
- **ZapFlow** (github.com/matheusmongarde/zapflow, MIT) foi só referência: não serve como base (uma empresa por instalação, IA não agenda).
- **A empresa vem do canal** (segredo na URL do webhook → `canais.webhook_token_hash`), nunca do texto do cliente.
- **Agendamento atômico no banco**: `criar_agendamento` / `remarcar_agendamento` / `cancelar_agendamento` (security definer, só service_role),
  constraint de exclusão por profissional + `chave_idempotencia`. Nada de checar-e-inserir no código.
- **Prompt fixo** em `src/lib/agente/prompt.ts` (`REGRAS_FIXAS`); a empresa só edita `config_ia` (campos guiados).
- **Aviso à empresa** = passo fixo do código (`avisarEmpresa`) com status/tentativas; a varredura reenvia.
- **Fila sem serviço extra**: webhook grava → `after()` processa; `/api/worker/varrer` (Bearer `CRON_SECRET`, a cada minuto via pg_cron) refaz o que ficou.
- **Google**: painel é a fonte da verdade; eventos do sistema têm id `iris<uuid>`; eventos manuais só bloqueiam horário.
- **LGPD**: aviso de atendimento automatizado na 1ª resposta; não coletar dados de saúde.
  O aviso (`AVISO_AUTOMACAO`) não oferece atendente de propósito (decisão do usuário): quem decide passar para a equipe é a IA.
- **Simulador** (canal `tipo = 'simulador'`): IA real, sem gravar nem enviar nada.
- **Fluxo editável pela empresa** (`config_ia`: pedir_nome, ia_pode_remarcar, ia_pode_cancelar, antecedencia_alteracao_horas):
  aplicado no código (`src/lib/atendimento/regras.ts`) e descrito no prompt.
- **Anti-abuso**: máx. 30 respostas da IA por conversa/hora (`LIMITE_RESPOSTAS_POR_HORA` no worker) e 40/hora por empresa
  no simulador (`LIMITE_SIMULADOR_POR_HORA`, conta em `uso_ia`).
- **Tela da equipe** (`/equipe`): dia de cada profissional para deixar aberto num PC/TV; lógica pura em
  `src/lib/agenda/dia-da-equipe.ts`; só primeiro nome do cliente, nunca telefone.
- **Visual** (12/2026): fonte Figtree (`next/font`), paleta escura + vermelhos (onyx/carbon-black, mahogany/strawberry red,
  silver/dust-grey, white-smoke) em variáveis no topo de `globals.css`; botão principal escuro, `.destaque` vermelho; lateral do
  painel escura. Landing pública em `/` (`src/app/page.tsx` + `landing.css`, preço lido de `cobranca_config`).
  Marca, paleta, preço e roteiro para vídeo: `docs/PRODUTO.md`. Movimento segue as skills de Emil Kowalski (ease-out forte,
  só transform/opacity). CSP sem nonce em `next.config.ts`.
- **Celular** (≤ 760px, `MenuCelular.tsx` + bloco "Celular" do `globals.css`): barra de cima com ☰, menu lateral vira gaveta
  (`data-menu` na `.casca`, fecha ao trocar de página/véu/Esc), atalhos fixos embaixo (Início, Conversas, Agenda, Alertas, Menu).
  Tabelas viram cartões empilhados (`td[data-rotulo]` mostra o nome do campo). Campos com 16px (iPhone não dá zoom).
- **Custo de IA por empresa**: cada resposta grava tokens e custo estimado em `uso_ia` (preços em `src/lib/agente/custos.ts`,
  atualizar ao trocar de modelo). Página `/admin` (só e-mails em `ADMIN_EMAILS`) mostra o gasto do mês por empresa.
- **Pagamento** (opcional por empresa, `config_ia.pagamento_*`): a IA pergunta Pix pela conversa ou no local; Pix só se houver chave
  (`problemaPagamento` em `regras.ts`); escolha em `agendamentos.forma_pagamento`. A IA nunca confirma pagamento recebido: o dono confere no banco e marca
  "Pix recebido" na Agenda (`pagamento_confirmado_em/_por`, migração 0010; só o servidor grava).
- **Classificação** (`src/lib/agente/classificador.ts`): chamada separada, em paralelo com a resposta, `tool_choice` forçado + zod;
  grava em `classificacoes` com `versao_prompt`. Alerta = `precisa_humano` ou prioridade alta (nunca no simulador). Página `/painel/alertas`.
  Mudou o prompt do classificador? Suba `VERSAO_CLASSIFICADOR` e rode `npm run eval` (50 casos em `evals/`).
- **IA fora do ar** (`src/lib/atendimento/resiliencia.ts`): mensagem fica pendente, conversa guarda `ia_falhas`/`ia_proxima_tentativa`
  (1, 2, 4, 8, 15 min), alerta "sistema" na 2ª falha, desculpas se atraso ≥ 5 min, vira erro só depois de 24 h.
- **Mensagem atrasada** (`src/lib/atendimento/chegada.ts`): vale a hora em que foi escrita no WhatsApp (`messageTimestamp`).
  Cliente escreveu há mais de 6 h (chega de uma vez depois de reconectar) → fica "ignorada" no painel, a IA não responde.
  Resposta do atendente pelo celular pausa a IA por 12 h contadas da hora da resposta (cria o cliente se a pausa ainda vale).
- **Fila de reenvio** (`src/lib/atendimento/reenvio.ts`): resposta da IA que não saiu pelo WhatsApp fica `pendente` com
  `proximo_envio_em`; a varredura reenvia o mesmo texto (sem chamar a IA) por até 2 h, cancela se a equipe respondeu,
  e depois disso vira erro + alerta "sistema".
- **Assinatura** (`src/lib/assinatura/`, migração 0008): plano único com preço em `cobranca_config`; empresa nova ganha teste
  grátis (trigger); pagamento confirmado no Asaas = +30 dias via `registrar_pagamento` (idempotente pelo id do pagamento).
  Vencida → `dias_tolerancia` com faixa no painel → bloqueada: a IA não responde (worker) e o painel só mostra a assinatura.
  O webhook (`/api/asaas/webhook`, header `asaas-access-token`) só manda reler os pagamentos no Asaas; nunca libera pelo corpo.
  Mesma conta Asaas do XMLBOT/Verificador, `externalReference` = `IRIS:<empresa>`. Gestão no painel central (xmlbot-admin, `/iris`).
- **Teto de gasto de IA** (`src/lib/assinatura/teto.ts`, migração 0009): US$/mês por empresa (padrão em `cobranca_config`,
  próprio em `assinaturas`), mês de Brasília, conta o simulador. Bateu: a IA pausa até o dia 1 e a empresa é avisada uma vez.
  O cliente vê só a porcentagem. Isenta não tem teto. Sem leitura (migração não rodada) → libera.
- **Conexão do WhatsApp**: `/instance/connect` com a conexão `close` ABRE outra conexão na Evolution. A tela só lê o QR
  quando está `conectando`; só o botão pede o QR com a conexão fechada.
- **Lembrete** (`src/lib/atendimento/lembrete.ts` + `lembretes.ts`, migração 0011): varredura manda `config_ia.lembrete_horas`
  antes (2/12/24/48, padrão 24, só 7h–21h), autor `lembrete` na conversa; a IA confirma com `confirmar_presenca`
  (`agendamentos.cliente_confirmou_em`). Remarcar zera o lembrete (trigger). Fila = função `lembretes_a_enviar` (só service_role).
- **WhatsApp caído** (`src/lib/atendimento/queda.ts` + `queda-aviso.ts`): `canais.desconectado_em` quando cai estando conectado;
  passou 5 min → e-mail uma vez (`queda_avisada_em`) para `email_aviso` + donos; faixa vermelha no painel. Desconectar de propósito não avisa.
  E-mail do sistema = SMTP (`src/lib/email/enviar.ts`, Gmail com senha de app); sem SMTP, só o painel.
- **Um login = uma empresa** (migração 0012): `criar_empresa` trava por usuário e recusa com `empresa_ja_existe` se ele já é membro;
  a tela de cadastro manda para o painel nesse caso e trava o botão (clique duplo criou 2 empresas em 11/12/2026).
- **Senha e equipe**: "Esqueci minha senha" e convites caem em `/auth/redefinir` → `/nova-senha`. Convite (só o dono, `/painel/usuarios`,
  até 10) usa `generateLink` + e-mail próprio; papel `atendente` não convida nem cancela assinatura. Um login = uma empresa.
- **Reservas por diária (pousada)** (migração 0013, `src/lib/reservas/`): tipos de quarto com quantidade (`quartos`); reserva ocupa as
  noites de `entrada` até a véspera de `saida`. Trava no banco (`criar_reserva`/`remarcar_reserva`/`cancelar_reserva`, `FOR UPDATE` no quarto,
  conta reservas por noite, `chave_idempotencia`): nunca passa da quantidade. Ferramentas da IA só entram se a empresa tem quarto ativo
  (`definicoesDaEmpresa`). Sinal opcional (`config_ia.reserva_sinal_pct`, exige chave Pix): reserva fica `aguardando_sinal` segurando o quarto;
  o dono marca "Sinal recebido" em `/painel/reservas`; vencido o prazo, `expirar_sinais` cancela na varredura. Google = evento de dia inteiro.
  Fora por enquanto: preço por temporada/fim de semana, escolher número do quarto, lista de espera.
- **Reserva de mesa (restaurante)** (migração 0014, `src/lib/mesas/`): tipos de mesa por tamanho com quantidade (`mesas`), horários de reserva
  por dia (`mesa_horarios`, inícios de `intervalo` em `intervalo` até o `fim` inclusive). A reserva segura a mesa por `config_ia.mesa_duracao_min`;
  `criar_reserva_mesa` (FOR UPDATE nas mesas da empresa) escolhe a menor mesa livre que cabe o grupo e nunca passa da quantidade.
  Sem sinal: tolerância (`mesa_tolerancia_min`) no prompt e no lembrete, "Não veio" no painel. Grupo acima de `mesa_grupo_max` a IA não
  reserva (`grupo_grande` → chamar_atendente); o painel pode. Bloqueio sem profissional ('tudo' ou 'mesas') = restaurante fechado. Ferramentas só se há mesa ativa.
- **Fechamento por área** (migração 0015, `src/lib/fechamentos.ts`): `bloqueios.area` = tudo/agenda/quartos/mesas; folga de profissional é
  sempre 'agenda' (gatilho). Quartos fechados entram em `reserva_noites_lotadas` (trava) e o código avisa "fechado" antes; mesas pelo `mesa_impedimento`.
  Telas Quartos e Mesas programam dias inteiros (`Fechamentos.tsx`); "Todos" em Profissionais escolhe a área.
- **Chave de idempotência** (`src/lib/atendimento/chave.ts`): se cair num registro cancelado, deriva outra chave (cancelar e pedir igual de novo).
- **Relatório do mês** (`/painel/relatorio`, contas puras em `src/lib/relatorio/mes.ts`): só números do atendimento
  (agendamentos, faltas, mensagens recebidas, respostas da IA, alertas, lembretes). Sem faturamento, de propósito (decisão do usuário).
- **Planos por ramo** (migração 0016, `src/lib/acesso.ts`): `empresas.plano` = servicos/reservas/completo. Um módulo usa
  `cobranca_config.valor_mensal_centavos`; completo usa `valor_completo_centavos`. Só o servidor troca (`definir_plano`, muda plano
  e valor juntos; Asaas via `atualizarValor`). Escolhido no cadastro, trocado em Assinatura (só o dono). O plano esconde telas
  (`podeAbrir`) e tira quartos/mesas da IA (worker).
- **Permissão por tela** (migração 0016): `membros.telas` = grupos (`GRUPOS` em `acesso.ts`), null = todas; dono vê tudo.
  Cada página e cada server action chamam `exigirTela(rota)` (action pode ser chamada de qualquer rota). No banco (migração 0017,
  `posso_editar(empresa, grupos)`): escrita em cadastros só com "cadastros", config_ia com ia/empresa/cadastros, empresas com
  "empresa", conversas/alertas com "conversas", texto das mensagens só com "conversas", apagar cliente só dono. Leitura dos
  demais dados continua por empresa. Nova escrita pelo login do usuário? Confira o grupo da política (`tests/db/escrita-por-tela.test.ts`).
- **Desempenho do painel**: `exigirSessao` em `cache()` (uma leitura por requisição), consultas do layout em paralelo,
  `Atualizar` só relê com a aba visível.
- **Aviso ao profissional**: `profissionais.whatsapp_aviso` (opcional); `avisarEmpresa` manda o mesmo aviso do agendamento
  para ele (outra linha em `notificacoes`, a varredura reenvia). Sem custo de IA.
- **Mapa do atendimento saiu** (12/2026): `/painel/fluxo` redireciona; Pix em Dados da empresa e lembrete em Comportamento da IA
  (`BlocoConfig` + `src/lib/configuracao/campos.ts`). Ligar a IA (`LigarIa.tsx`, Início e IA) exige WhatsApp conectado.
  Alerta aberto = faixa em todas as telas + número na aba (`TituloAlertas.tsx`, relê o painel a cada minuto).
- **Agendamento pela equipe** (`/painel/agenda/novo`, contas puras em `src/lib/agenda/manual.ts`): cliente que ligou ou vinha
  de outra agenda, com repetição (semanal/quinzenal/4 semanas, até 26 vezes). Cada ocorrência = `criar_agendamento` com
  `origem 'painel'`, sem conversa; chave = lote do formulário + horário (reenviar não duplica); ocupado fica de fora e é listado.
  Cliente achado pelo telefone com e sem o 9. Não avisa a empresa no WhatsApp; lembrete e Google funcionam normalmente.
- **Vagas por serviço** (migração 0018, `servicos.vagas_por_horario`): null = um cliente por vez com cada profissional; 2 a 100 = até N no
  mesmo horário, **somando todos os profissionais** (lava-jato: até 5 carros). Trava no gatilho `agendamento_confere_vagas` (bloqueia o serviço,
  conta o pico, erro `exclusion_violation` = 'conflito'); `picoNoPeriodo` em `disponibilidade.ts` faz a mesma conta para oferecer horários.
  O mesmo profissional nunca faz dois serviços diferentes ao mesmo tempo. Baixar o limite não mexe nos já marcados.
- **Vídeo de treinamento na Ajuda** (`src/lib/treinamento.ts`): YouTube não listado, só o código do vídeo na constante (vazio = some da tela);
  nada do YouTube carrega antes do clique. CSP libera só `frame-src youtube-nocookie.com`. Trocou o vídeo? Confira os tempos dos capítulos.
- Segurança: ver `docs/SEGURANCA.md`. Passos manuais de implantação: `docs/O-QUE-VOCE-PRECISA-FAZER.md`.

## Regras de trabalho

- Nunca colocar segredo no repositório; variáveis em `.env.local` (modelo em `.env.example`).
- Testes obrigatórios para o que é crítico: agendamento, isolamento entre empresas (RLS), validação de token/assinatura, idempotência.
  `npm test` usa PGlite (Postgres em memória), não precisa de Supabase.
- Antes de terminar: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- Painel: componentes de servidor + server actions. Escrita com o cliente do usuário (RLS) quando a política permite;
  quando precisar do admin (`supabaseAdmin()`), confira antes que o registro é da empresa logada.

## Não verificado ainda

Supabase, Anthropic (Haiku 5.5), Vercel (https://iris-atende.vercel.app) e pg_cron já rodaram de verdade.
Evolution API v2.3.8 conferida em 04/12/2026 (PC de casa + túnel Cloudflare): criação da instância, QR Code, webhook
`messages.upsert` (formato com `addressingMode: 'lid'`) e agendamento real pelo WhatsApp de ponta a ponta.
OAuth do Google conferido em 04/12/2026 (app em modo de teste): conexão no painel e evento criado no Google Agenda.
App do Google publicado em 09/12/2026 (verificação do Google ainda não pedida: o cliente vê o aviso de app não verificado).
Evolution numa VPS desde 09/12/2026, atrás de Nginx + HTTPS. Infra, passagens entre máquinas e erros já enfrentados
ficam nas notas do Obsidian (fora do repositório, que é público): `Obsidian Vault/Projetos/Iris Atende/`.