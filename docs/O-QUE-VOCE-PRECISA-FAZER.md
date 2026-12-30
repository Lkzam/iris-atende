# O que você precisa fazer (manual)

Tudo que dava para fazer sem você já está pronto e testado (79 testes). Estes passos precisam de contas, cartão ou do seu celular.
Siga na ordem. Nenhuma chave vai para o GitHub: elas ficam só na Vercel (e no seu `.env.local`, se for rodar no PC).

## 1. Supabase (banco + login) — grátis para começar
1. Crie a conta em supabase.com → **New project** (região São Paulo). Guarde a senha do banco no seu gerenciador de senhas.
2. **SQL Editor** → rode, um por vez e nesta ordem, o conteúdo dos arquivos de `supabase/migrations/`:
   `..._esquema.sql`, `..._rls.sql`, `..._funcoes.sql`, `..._seguranca_e_fluxo.sql`, `..._uso_ia.sql`.
   (Se você já rodou os 4 primeiros, rode só o `..._uso_ia.sql`.)
3. **Project Settings → API**: copie *Project URL*, *anon key* e *service_role key*.
4. **Authentication → URL Configuration**: em *Site URL* coloque o endereço do app (passo 4).

## 2. Chave do Claude (Anthropic) — paga por uso
1. console.anthropic.com → crie a conta, cadastre o cartão e um **limite de gasto mensal** (Billing → Limits).
2. **API Keys → Create key**. Essa é a `ANTHROPIC_API_KEY`.

## 3. Evolution API (WhatsApp grátis) — precisa de uma VM
1. Uma VM Linux com Docker (ex.: Oracle Cloud Free, Hetzner, Contabo; ~1 GB de RAM basta para começar) e um domínio/subdomínio
   apontando para ela (ex.: `evolution.seudominio.com.br`) com HTTPS.
2. Instale a **Evolution API v2** seguindo o guia Docker oficial (doc.evolution-api.com). Defina uma
   `AUTHENTICATION_API_KEY` forte (gere com um gerador de senhas).
3. Anote: URL pública → `EVOLUTION_URL`; a chave → `EVOLUTION_API_KEY`.
4. Se quiser, eu faço esse passo com você por SSH quando tiver a VM.

## 4. Vercel (hospedagem) — grátis para começar
1. vercel.com → entre com o GitHub → **Add New Project** → importe `Lkzam/iris-atende`.
2. Em **Environment Variables** cadastre todas do `.env.example`. Para gerar os segredos, rode no PowerShell:
   ```powershell
   -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
   ```
   Use uma saída para `CHAVE_CRIPTOGRAFIA` e outra para `CRON_SECRET`.
3. `APP_URL` = o endereço que a Vercel der (ex.: `https://iris-atende.vercel.app`). Depois do primeiro deploy, confira e faça *Redeploy*.

## 5. Varredura a cada minuto (obrigatório)
No SQL Editor do Supabase, rode o bloco `cron.schedule` do README trocando `SEU-APP` e `SEU_CRON_SECRET`.
Sem isso, mensagens que falharem não são respondidas depois e avisos que falharem não são reenviados.

## 6. Google Agenda (opcional, pode deixar para depois)
Passo a passo no README, seção "Google Agenda". Sem ele, a agenda funciona pelo painel normalmente.

## 6b. Assinatura mensal (Asaas)
1. Rode `supabase/migrations/20261209000008_assinaturas.sql` no SQL Editor (empresas que já existem ganham o teste grátis a partir de agora).
2. Na Vercel: `ASAAS_API_KEY` (a mesma chave do XMLBOT), `ASAAS_SANDBOX=false` e `ASAAS_WEBHOOK_TOKEN` (gere com `openssl rand -hex 24`). Redeploy.
3. No Asaas, **Integrações > Webhooks > Adicionar**: URL `https://SEU-APP/api/asaas/webhook`, o mesmo token, eventos
   `PAYMENT_CONFIRMED` e `PAYMENT_RECEIVED`, fila ativa. Pagamentos do XMLBOT/Verificador que chegarem aqui são ignorados.
4. Rode também `supabase/migrations/20261209000009_teto_ia.sql` (teto de gasto de IA por empresa, padrão US$ 12/mês).
5. Preço, dias de teste e de tolerância: no painel central (xmlbot-admin → Iris Atende). Padrão: R$ 99, 7 dias, 5 dias.
6. Teste no sandbox antes, se quiser: `ASAAS_SANDBOX=true` com uma chave do sandbox.

## 6c. Lembrete, WhatsApp caído, esqueci a senha e equipe
1. Rode `supabase/migrations/20261209000011_lembrete_queda_equipe.sql` no SQL Editor.
2. E-mail do sistema (avisa quando o WhatsApp da empresa cai e manda os convites da equipe): crie um Gmail só do Iris,
   ligue a verificação em 2 etapas e gere uma **senha de app** em myaccount.google.com/apppasswords.
   Na Vercel: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORTA=465`, `SMTP_USUARIO` (o Gmail), `SMTP_SENHA` (a senha de app),
   `EMAIL_REMETENTE=Iris Atende <o-gmail>`. Redeploy. Sem isso tudo funciona, mas o aviso de queda fica só no painel e não dá para convidar.
3. **Supabase → Authentication → Emails → SMTP Settings**: o mesmo Gmail (host `smtp.gmail.com`, porta 465, usuário, senha de app).
   O envio padrão do Supabase só entrega para e-mails da equipe do projeto: sem isso, "Esqueci minha senha" não chega nos clientes.
4. **Supabase → Authentication → URL Configuration → Redirect URLs**: adicione `https://SEU-APP/auth/redefinir`.
5. (Recomendado) **Authentication → Emails → Templates → Reset password**: troque o link por
   `{{ .SiteURL }}/auth/redefinir?token_hash={{ .TokenHash }}&type=recovery` (funciona mesmo se abrir o e-mail no celular).

## 6d. Vários clientes no mesmo horário (lava-jato, aula em grupo)
1. Rode `supabase/migrations/20261230000018_vagas_por_servico.sql` no SQL Editor **antes** de publicar o código novo
   (sem a coluna, a IA e o Novo agendamento não encontram os serviços).
2. Em **Serviços e preços**, marque "Aceita mais de um cliente no mesmo horário" e diga até quantos.

## 7. Primeiro teste de ponta a ponta (≈ 15 min)
1. Abra o app → **Criar conta** → confirme o e-mail → cadastre a empresa (nicho salão).
2. **Testar a IA**: mande "oi", "quanto é o corte?", "tem horário amanhã à tarde?", "pode marcar às 15h, sou a Maria".
   Confira se ela confirma antes de agendar. (No simulador nada é gravado.)
3. **WhatsApp e Google** → *Conectar WhatsApp* → leia o QR com um celular de teste.
4. **Dados da empresa**: coloque o SEU número pessoal em "WhatsApp que recebe os avisos".
5. **Comportamento da IA** → *Ligar IA*.
6. De outro celular, mande mensagem para o número conectado e marque um horário.
   Esperado: resposta em ~10–30 s, agendamento em **Agenda**, aviso no seu número.
7. Responda o cliente pelo celular da empresa: a IA deve parar naquela conversa (aparece "IA pausada").
8. Me mande o que deu diferente (print ou texto). Os pontos que mais podem precisar de ajuste são o formato do webhook da
   Evolution (varia entre versões) e o QR Code.

## Como editar o fluxo do atendimento (no painel)

| Quero... | Onde |
|---|---|
| Mudar serviços, preços, duração | **Serviços** |
| Quem faz qual serviço, expediente, folgas e feriados | **Profissionais e horários** |
| Antecedência mínima, até quantos dias abre a agenda, horários de 15 em 15/30 em 30 | **Comportamento da IA** |
| Pedir ou não o nome antes de agendar | **Comportamento da IA → Fluxo do atendimento** |
| IA pode remarcar/cancelar, ou manda para a equipe | **Comportamento da IA → Fluxo do atendimento** |
| Remarcar/cancelar pela IA só até X horas antes | **Comportamento da IA → Fluxo do atendimento** |
| Jeito de falar, boas-vindas, FAQ (estacionamento, pagamento...), regras da casa | **Comportamento da IA** |
| Assumir uma conversa / devolver para a IA | **Conversas** → abrir a conversa |
| Cancelar, marcar "concluído" ou "faltou" | **Agenda** |
| Testar qualquer mudança antes de valer | **Testar a IA** |

As opções do "Fluxo do atendimento" são aplicadas pelo sistema, não só pela IA: mesmo que o cliente insista, ela não consegue
cancelar se a empresa desligou o cancelamento.

O que **não** dá para editar (de propósito): as regras de segurança (não inventar preço, confirmar antes de agendar,
não pedir dados sensíveis, chamar uma pessoa quando necessário).

## Custos estimados para começar
- Supabase, Vercel: grátis no início.
- VM da Evolution: grátis (Oracle Free) a ~R$ 30/mês.
- Claude: cobra por uso. O padrão é o **Haiku 5.5** (`ANTHROPIC_MODEL=claude-haiku-5-5`), estimado em ~R$ 0,08 por atendimento.
  Se a qualidade não bastar no **Testar a IA**, troque para `claude-sonnet-5-5` (~10x mais caro). Defina um limite mensal no console.

## Quanto cada empresa gasta de IA (para cobrar sem prejuízo)
1. Na Vercel, coloque seu e-mail de login em `ADMIN_EMAILS` (e, se quiser, a cotação em `COTACAO_DOLAR`).
2. Abra `SEU-APP/admin`: gasto do mês por empresa em R$, conversas, custo por conversa e uso no simulador.
   Outros usuários recebem "página não encontrada".
3. O valor é uma estimativa pelos tokens; a fatura oficial fica em console.anthropic.com. Compare nos primeiros dias.
