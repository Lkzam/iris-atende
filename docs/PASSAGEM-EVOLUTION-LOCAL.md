# Passagem: Evolution API no PC de casa (para o próximo Claude)

Escrito em 03/12/2026 para continuar o trabalho em outra máquina; atualizado em 04/12/2026 com a Evolution
instalada e testada no PC de casa. Leia também `CLAUDE.md` e `README.md`.
Responda sempre em **português do Brasil**.

## Onde estamos

| Parte | Situação |
|---|---|
| Supabase | Todas as migrações rodadas (incluindo `..._uso_ia.sql`). "Confirm email" está **desligado** (ligar antes de clientes reais). |
| Claude (Anthropic) | Chave criada e funcionando. Modelo padrão `claude-haiku-5-5`. Custo por empresa em `/admin` (precisa `ADMIN_EMAILS`). |
| Vercel | No ar em **https://iris-atende.vercel.app**. Variáveis cadastradas: Supabase, Anthropic, `APP_URL`, `CHAVE_CRIPTOGRAFIA`, `CRON_SECRET`, `ADMIN_EMAILS`, `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. |
| Varredura | `pg_cron` agendado no Supabase (job `iris-varrer`, a cada minuto) chamando `/api/worker/varrer`. Conferir com `select status_code, content from net._http_response order by created desc limit 5;` (esperado 200). |
| Painel | Cadastro, empresa, serviços, Mapa do atendimento (`/painel/fluxo`) e Testar a IA funcionando. O simulador **não grava** agendamento (é proposital). |
| WhatsApp | **Funcionando** (04/12/2026): Evolution v2.3.8 no PC de casa, conectada por QR Code; um cliente real marcou um corte pelo WhatsApp de ponta a ponta. Detalhes em "Como ficou a instalação". |
| Google Agenda | **Funcionando** (04/12/2026): projeto no Google Cloud criado uma vez para a plataforma; cada empresa só clica em "Conectar Google Agenda". App em **modo de teste**: só e-mails cadastrados em Usuários de teste e acesso expira a cada 7 dias. Antes do 1º cliente real: Google Auth Platform → Público-alvo → **Publicar app** (sem verificação: aviso "app não verificado", até 100 usuários, sem expirar em 7 dias). Verificação completa depois, com domínio próprio. |

## Como ficou a instalação (04/12/2026)

- Pasta `C:\evolution\` (fora do repositório): `docker-compose.yml` + `.env`. Dois containers:
  `evolution_api` (`evoapicloud/evolution-api:v2.3.8`, só em `127.0.0.1:8080`) e `evolution_tunel`
  (`cloudflare/cloudflared:2026.11.1`, túnel rápido para `http://api:8080`). Não precisa instalar o cloudflared no Windows.
- Docker Desktop instalado por usuário (WSL 2). Foi preciso rodar `wsl --install --no-distribution` como administrador e reiniciar.
  O `docker.exe` fica em `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin` (pode não estar no PATH de shells antigos).
- Banco: Session pooler do Supabase com `?schema=evolution`; 57 migrações da Evolution aplicadas. A sessão do WhatsApp
  sobrevive a reiniciar o container.
- `CORS_ORIGIN=*`: a Vercel chama do servidor sem cabeçalho `Origin`, e com uma lista fechada a Evolution responde
  "Not allowed by CORS". Quem protege é a API key (sem ela: 401).
- Endereço do túnel: `docker compose logs tunel | findstr trycloudflare` (na pasta `C:\evolution`). Ele muda quando o
  container do túnel reinicia: atualizar `SERVER_URL` no `.env`, `EVOLUTION_URL` na Vercel e fazer Redeploy.
- Armadilhas que aconteceram: senha do banco com `@` precisa ir codificada (`%40`) na URI, e os colchetes de
  `[YOUR-PASSWORD]` também devem ser apagados.

### Formato real do webhook (conferido nos logs)

- `messages.upsert` chega com `key.remoteJid` em `<número>@s.whatsapp.net`, `key.remoteJidAlt` preenchido e
  `key.addressingMode: 'lid'`. O `lerWebhookEvolution` já trata isso.
- `messageType` visto: `conversation`, `stickerMessage`, `imageMessage`, `videoMessage`. Vídeo/figurinha caem na resposta
  de "mídia não suportada", como previsto.
- Nenhum grupo nem `status@broadcast` apareceu no período do teste.

### Atenção: número pessoal conectado

No teste o WhatsApp conectado foi o **número pessoal** do usuário, então a IA atende qualquer pessoa que mandar
mensagem para ele (no teste chegaram mensagens de 3 conversas diferentes). Para uso real, conectar um número só da empresa.

## Por que no PC de casa

O usuário não tem VPS. Oracle Free exige CNPJ no Brasil; Google Cloud pede pré-pagamento de R$ 170. Decisão: rodar a
Evolution **no PC de casa** para testar de graça. Quando tiver cliente pagante, migrar para uma VPS barata
(ex.: Hostinger KVM 1, ~R$ 30/mês) trocando só `EVOLUTION_URL` na Vercel.

Limitações aceitas: só funciona com o PC ligado; o endereço do túnel rápido da Cloudflare muda quando reinicia.

## Plano de instalação (Windows)

1. **Docker Desktop** (com WSL 2). Pede um reinício do Windows. O usuário instala; confirme com `docker version`.
2. **Evolution API v2** em Docker, leve:
   - Banco: **Postgres do próprio Supabase**, num schema separado `evolution` (não misturar com `public`).
     Use a URI do **Session pooler** (Supabase → Connect), porque a conexão direta é só IPv6.
     Ex.: `postgresql://postgres.<ref>:<SENHA>@aws-...pooler.supabase.com:5432/postgres?schema=evolution`.
     O usuário cola a senha direto no arquivo `.env` da Evolution, **nunca no chat**.
   - Sem Redis: `CACHE_REDIS_ENABLED=false`, `CACHE_LOCAL_ENABLED=true`.
   - Não guardar histórico (o nosso sistema já guarda): `DATABASE_SAVE_DATA_NEW_MESSAGE=false`,
     `DATABASE_SAVE_MESSAGE_UPDATE=false`, `DATABASE_SAVE_DATA_CONTACTS=false`, `DATABASE_SAVE_DATA_CHATS=false`;
     manter `DATABASE_SAVE_DATA_INSTANCE=true`.
   - `AUTHENTICATION_API_KEY`: gerar uma chave forte localmente (ex.: 48 hex). Ela vira `EVOLUTION_API_KEY` na Vercel.
   - Confira nome da imagem e variáveis na doc oficial (doc.evolution-api.com) antes de subir — mudam entre versões
     (a imagem v2 recente é `evoapicloud/evolution-api`).
   - Guarde o `docker-compose.yml` e o `.env` da Evolution **fora deste repositório** (ex.: `C:\evolution\`).
3. **Túnel HTTPS grátis**: `cloudflared tunnel --url http://localhost:8080` → dá um `https://xxxx.trycloudflare.com`.
   Ajuste `SERVER_URL` da Evolution para esse endereço.
4. **Vercel**: cadastrar `EVOLUTION_URL` (o endereço do túnel, sem barra no final) e `EVOLUTION_API_KEY`; **Redeploy**.
5. **Testar**: no painel, Conexões → conectar WhatsApp (QR Code). O próprio sistema cria a instância e o webhook
   (`/instance/create` com `WHATSAPP-BAILEYS`, webhook para `https://iris-atende.vercel.app/api/webhooks/evolution/<token>`)
   — ver `src/lib/whatsapp/evolution.ts`. Depois: informar o número de avisos em Empresa, ligar a IA, mandar mensagem
   de **outro** celular e conferir se o agendamento aparece na Agenda.

Quando o túnel mudar de endereço: atualizar `SERVER_URL` da Evolution, `EVOLUTION_URL` na Vercel e fazer Redeploy.

## Depois do WhatsApp

- Google Cloud OAuth: redirect `https://iris-atende.vercel.app/api/google/callback`; cadastrar `GOOGLE_CLIENT_ID` e
  `GOOGLE_CLIENT_SECRET` na Vercel. Em modo teste o acesso expira a cada 7 dias.
- Supabase → Authentication → URL Configuration: Site URL `https://iris-atende.vercel.app` e redirect
  `https://iris-atende.vercel.app/**` (confirmar se o usuário já fez).
- Religar "Confirm email" no Supabase antes de clientes reais.

## Regras que valem sempre

- Nunca pedir que o usuário cole chaves/senhas no chat; nunca digitar segredos em formulários web por ele.
- Segredos só em variáveis de ambiente (`.env.local` é ignorado pelo git; `.env.example` documenta).
- A empresa é identificada pelo canal (token do webhook), nunca pelo texto do cliente.
- O prompt de segurança do agente é fixo; avisar o cliente que o atendimento é automático (LGPD); não coletar dados de saúde.
- Testes obrigatórios nas áreas críticas (`npm test`).
