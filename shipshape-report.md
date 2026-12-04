# Shipshape review — Iris Atende (04/12/2026)

Passes rodados: 🎨 Design e 🔒 Segurança (o de negócio não foi pedido).
Escopo: leitura do código inteiro de `src/`, `next.config.ts`, migrações e docs; tela de login conferida no navegador
(build local). As telas internas não foram vistas renderizadas (precisam de login): a revisão delas é pelo código.

## Veredito

Pronto para piloto depois de duas coisas: o **limite de custo do "Testar a IA"** (corrigido nesta revisão) e **ligar
"Confirm email" no Supabase**. A base de segurança já era boa (RLS, tokens cifrados, webhook com segredo, testes).
O visual era limpo, mas genérico: sem marca, sem página ativa no menu, fonte do sistema. Isso foi corrigido.

## 🎨 Design — antes 5/10 · depois 7/10

| Sev | Where | Before (what's there) | After (what to do) | Why |
|-----|-------|-----------------------|--------------------|-----|
| HIGH | Menu lateral (`painel/layout.tsx`) | 10 links soltos, nenhum marcado como página atual | Grupos (Dia a dia / Atendimento / Conta) + página atual destacada com `aria-current` (**feito**) | A pessoa não sabia onde estava |
| HIGH | Marca / favicon | Só texto "Iris Atende"; favicon padrão do Next | Logo SVG da íris + `icon.svg` (**feito**) | Produto sem identidade parece protótipo |
| MEDIUM | Tipografia (`globals.css`) | Fonte do sistema, h1/h2 sem escala | Figtree via `next/font` (auto-hospedada), escala ~1.2, números tabulares nos horários (**feito**) | Credibilidade e leitura de horários |
| MEDIUM | Estados de componente | Sem hover em secundário/perigo, sem foco visível próprio, sem pressão | Hover, `:focus-visible`, `scale(0.97)` no clique, 120–150ms, `prefers-reduced-motion` (**feito**) | Feedback e acessibilidade (teclado) |
| MEDIUM | Início (`painel/page.tsx`) | "Olá!" fixo; tabela de passos com selos "feito/falta" | Saudação pela hora + data; lista de passos com marcador e barra de progresso, some quando tudo pronto (**feito**) | Menos tabela, mais orientação |
| MEDIUM | Agenda | Status cru ("confirmado"); botões em linha sem respiro; links "7 dias 14 dias" | Selos com texto ("Confirmado"), ações agrupadas à direita, abas de período (**feito**) | Leitura rápida no dia a dia |
| MEDIUM | Mobile (≤760px) | Os 10 links quebravam em várias linhas no topo | Menu numa faixa com rolagem horizontal (**feito**) | Usável no celular do dono |
| LOW | Login | Título + dois botões iguais lado a lado | Logo, título pelo modo, botão principal largo e "Criar conta" como link (**feito**) | Uma ação principal por tela |
| LOW | Acento roxo `#5b3fd1` | Lembra o roxo "padrão de IA" | Mantido de propósito: é a cor da íris (marca Nova Iris) | Cor com motivo deixa de ser clichê |
| NIT | Páginas internas (serviços, profissionais, IA) | Formulários longos sem agrupamento visual | Próximo passo: dividir em seções com subtítulo | — |

**Score: 7/10** — agora tem marca, hierarquia e estados; falta ver as telas internas renderizadas e agrupar os
formulários longos.

**Três mudanças de maior efeito:** menu com página ativa e grupos; marca + fonte própria; tela da equipe (nova).

## 🔒 Segurança — 8/10

| Sev | Conf | Layer | Finding | Where | Fix |
|-----|------|-------|---------|-------|-----|
| HIGH | confirmed | APIs / custo | "Testar a IA" sem limite: cadastro aberto + "Recomeçar" zerava o limite por conversa → qualquer conta nova gastava o crédito da Anthropic sem parar | `painel/simulador/page.tsx` | Limite de 40 respostas/hora **por empresa**, contado em `uso_ia` (que não é apagado) (**feito**) |
| MEDIUM | likely | Auth | "Confirm email" desligado no Supabase: qualquer e-mail cria conta sem provar que é dono; se `ADMIN_EMAILS` tiver um e-mail ainda sem conta, alguém pode criá-lo e abrir `/admin` | Supabase → Auth | Ligar "Confirm email" antes de clientes reais (pendente, manual) |
| MEDIUM | confirmed | Headers | Sem `Content-Security-Policy` | `next.config.ts` | CSP sem nonce (guia do Next): só recursos do próprio site, `frame-ancestors 'none'`, `form-action 'self'` (**feito**, login testado com ela) |
| LOW | confirmed | Info | Erro da Evolution (URL e corpo da resposta) aparecia na tela do cliente | `painel/conexoes/page.tsx` | Mensagem genérica na tela, detalhe só no log (**feito**) |
| LOW | theoretical | Privacidade | Tela da equipe fica à vista na recepção | `/equipe` | Mostra só primeiro nome + serviço, nunca telefone (**feito**, com teste) |
| LOW | confirmed | Sessão | Tela da equipe exige login de dono num PC compartilhado (quem senta ali abre o painel) | `/equipe` | Próximo passo: link só-leitura com token próprio, sem acesso ao painel |
| NIT | confirmed | Deps | `npm audit --omit=dev`: 0 vulnerabilidades | — | — |

O que já estava bem: RLS em todas as tabelas com testes, FKs compostas por empresa, tokens do Google AES-256-GCM,
state do OAuth assinado, webhook por segredo com hash, cron com comparação em tempo constante, prompt fixo.

**Score: 8/10.** **O que um atacante tentaria primeiro:** criar contas em série e martelar o simulador para queimar o
crédito de IA (fechado agora); depois, testar e-mails de admin sem conta enquanto o "Confirm email" estiver desligado.

**Escopo:** revisão estática + build local; nenhum teste ativo contra a produção.

## Fix first (top 5)

1. [HIGH] Limite do simulador por empresa — `painel/simulador` — **feito**
2. [MEDIUM] Ligar "Confirm email" no Supabase — Auth — manual, antes do 1º cliente
3. [MEDIUM] CSP — `next.config.ts` — **feito**; conferir as telas internas depois do deploy
4. [HIGH design] Menu com página ativa + marca — **feito**
5. [LOW] Link só-leitura para a tela da equipe (sem login de dono no PC da recepção) — próximo passo
