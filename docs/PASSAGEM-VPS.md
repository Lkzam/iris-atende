# Passagem: Evolution do PC de casa para a VPS (para o próximo Claude)

Escrito em 09/12/2026. Continua de `docs/PASSAGEM-EVOLUTION-LOCAL.md` (Evolution no PC de casa, funcionando desde 04/12).
Responda sempre em **português do Brasil**.

## O que mudou desde a última passagem

1. **Páginas públicas** (commit `c25da42`, já na Vercel): `/` (início público; logado vai para `/painel`), `/privacidade`
   e `/termos`, com links no rodapé e no login. Exigidas pelo Google para publicar/verificar o app.
   Responsável e e-mail vêm de `LEGAL_RESPONSAVEL` e `LEGAL_EMAIL` (opcionais; **o usuário ainda precisa cadastrar na
   Vercel e fazer Redeploy**).
2. **Decisão:** a Evolution sai do PC de casa e vai para a **VPS da Hostinger que já roda o OpinAi** (projeto `DASH`,
   site `opina-ai.com`). Sobra muita máquina e os sistemas ficam isolados.

## A VPS (verificada em 07/12/2026)

- `root@187.127.39.80` · Ubuntu 26.04 · 2 vCPU · 7,7 GB RAM (~7 GB livres) · 93 GB de disco livres.
- **OpinAi, não mexer:** PM2 com `opinai` (porta 3000) e `opinai-coletor`, em `/var/www/opinai`; Nginx só com
  `opina-ai.com`/`www` (certbot). ufw ativo liberando só SSH, 80 e 443 (não liberar a 3000).
- **Instalado por nós:** Docker 29.10 + Compose (repositório oficial). Depois da instalação, o OpinAi seguiu online
  (PM2 ok, `https://opina-ai.com` 200).
- **`/opt/evolution/`**:
  - `docker-compose.yml`: `evolution_api` (`evoapicloud/evolution-api:v2.3.8`, só em `127.0.0.1:8080`, `mem_limit 700m`,
    volume `instancias`) e `evolution_tunel` (`cloudflare/cloudflared:2026.11.1`, túnel rápido para `http://api:8080`,
    temporário até existir o subdomínio). Imagens já baixadas. **Nada está ligado ainda.**
  - `.env` (`chmod 600`): mesmas opções do PC de casa (sem Redis, sem guardar histórico, `CORS_ORIGIN=*`), com uma
    **`AUTHENTICATION_API_KEY` nova** gerada na própria VPS (ninguém viu). Faltam:
    - `DATABASE_CONNECTION_URI=COLE_AQUI` → o usuário cola a mesma linha de `C:\evolution\.env` do PC de casa;
    - `SERVER_URL=https://trocar-depois.example` → trocar pelo endereço do túnel depois de ligar.

### Acesso SSH para o Claude

O outro computador tem uma chave própria autorizada na VPS. O Claude do PC de casa **não tem acesso**: gere uma chave
nesse PC (`ssh-keygen -t ed25519 -N "" -C "claude-pc-casa" -f ~/.ssh/vps_hostinger`), mostre a chave pública ao
usuário e peça para ele adicioná-la em `~/.ssh/authorized_keys` na VPS (ele entra com `ssh root@187.127.39.80` e a senha
dele). Depois use `ssh -i ~/.ssh/vps_hostinger root@187.127.39.80`. **Nunca use senha** nem peça a senha no chat.

## Feito em 09/12/2026 (Claude do PC de casa, chave SSH `~/.ssh/vps_hostinger` já autorizada)

- Evolution do PC de casa desligada de vez (`docker compose down` em `C:\evolution`; o volume antigo ficou lá).
- `.env` da VPS completo. **Atenção:** `DATABASE_CONNECTION_CLIENT_NAME` precisa ser `iris_evolution` (o mesmo do PC
  de casa); com outro nome a Evolution não enxerga a instância que já existe no banco.
- Evolution ligada na VPS com túnel rápido; `EVOLUTION_URL`/`EVOLUTION_API_KEY` trocadas na Vercel + Redeploy.
- Parte das chaves do WhatsApp ficava no volume do PC de casa: depois da troca vieram muitos "Bad MAC" e o envio falhou.
  O usuário reconectou pelo QR Code. Vários cliques em desconectar/gerar QR deixaram conexões duplicadas dentro da
  Evolution ("stream errored out" com `conflict: replaced` em loop): **`docker compose restart api` resolveu**.
- O endereço do túnel rápido muda se o container `tunel` reiniciar: aí trocar `SERVER_URL` e `EVOLUTION_URL` de novo.
  Por isso o passo 7 (subdomínio) é o próximo importante.

## O que falta, em ordem (passos 1 a 6 já feitos)

1. **Usuário:** colar a URI do banco no `.env` da VPS (`nano /opt/evolution/.env`, trocar `COLE_AQUI`).
2. **Usuário:** copiar a chave nova (`grep AUTHENTICATION_API_KEY /opt/evolution/.env`) para `EVOLUTION_API_KEY` na
   Vercel. Ainda sem Redeploy.
3. **Desligar a Evolution do PC de casa:** `docker compose down` em `C:\evolution`. **Obrigatório antes do passo 4**:
   as duas usam o mesmo schema `evolution` no Supabase e a mesma sessão do WhatsApp.
4. **Claude, na VPS:** `cd /opt/evolution && docker compose up -d`; conferir os logs da api (migrações e "listening");
   pegar o endereço com `docker compose logs tunel | grep trycloudflare`; pôr em `SERVER_URL` no `.env` e
   `docker compose up -d` de novo (recria a api com o novo valor).
5. **Usuário:** `EVOLUTION_URL` na Vercel = endereço do túnel (sem barra no final) → **Redeploy**.
6. **Testar:** `GET <túnel>/instance/fetchInstances` com o header `apikey` deve listar a instância já conectada (a sessão
   fica no banco, então talvez nem precise de QR Code). No painel, Conexões deve mostrar "conectado". Mandar mensagem de
   outro celular e ver a resposta. Se a instância aparecer desconectada, reconectar pelo QR Code no painel.
7. **Quando o usuário criar o DNS** (Hostinger → `opina-ai.com` → DNS → registro `A`, nome `evolution`,
   valor `187.127.39.80`):
   - novo arquivo `/etc/nginx/sites-available/evolution` (proxy para `127.0.0.1:8080`, só `server_name
     evolution.opina-ai.com`), link em `sites-enabled`, `nginx -t`, `systemctl reload nginx`,
     `certbot --nginx -d evolution.opina-ai.com`. **Não editar o arquivo do OpinAi.**
   - remover o serviço `tunel` do compose, `SERVER_URL=https://evolution.opina-ai.com`, `docker compose up -d --remove-orphans`;
   - usuário troca `EVOLUTION_URL` na Vercel para `https://evolution.opina-ai.com` e faz Redeploy.
8. Depois de tudo estável, o PC de casa pode apagar `C:\evolution` (guardar o `.env` antes, se quiser).

**Para desfazer na VPS:** `docker compose down` em `/opt/evolution`, apagar a pasta e (se criado) o arquivo do Nginx.
O OpinAi não depende de nada disso.

## Outras pendências

- Google: publicar o app (Google Auth Platform → Público-alvo → Publicar app). Verificação completa depois, com domínio
  próprio para o Iris (o Google não aceita `vercel.app`), as páginas `/privacidade` e `/termos` e um vídeo de demonstração.
- Conectar um **número só da empresa** no WhatsApp (o teste usou o número pessoal do usuário).
- Religar "Confirm email" no Supabase antes de clientes reais.
- Supabase → Authentication → URL Configuration com `https://iris-atende.vercel.app` (confirmar se já foi feito).
