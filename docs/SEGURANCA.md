# Revisão de segurança (2026-12-03, revista em 2026-12-04 — ver `shipshape-report.md`)

Revisão manual do código + testes automatizados. Itens marcados ✅ têm teste em `tests/`.

## O que foi verificado

| Área | Como está protegido | Teste |
|---|---|---|
| Uma empresa ver dados de outra (painel) | RLS em todas as tabelas, por `membros` | ✅ `tests/db/agendamento.test.ts`, `seguranca.test.ts` |
| Registro apontando para outra empresa | Chaves estrangeiras compostas `(empresa_id, id)` em conversas, mensagens, folgas, agendamentos | ✅ `seguranca.test.ts` |
| Painel alterar campos internos (canal da conversa, trava do worker) | Permissão por coluna: o painel só altera `modo`/`pausada_ate` nas conversas e campos de cadastro na empresa | ✅ `seguranca.test.ts` |
| Painel gravar agendamento/mensagem direto | Sem política de escrita; só o servidor (funções `security definer` restritas ao service_role) | ✅ |
| Tokens do Google | Tabela sem política (ninguém do painel lê) + cifrados AES-256-GCM | ✅ `seguranca.test.ts`, `cripto.test.ts` |
| Visitante sem login | Sem acesso a nenhuma tabela | ✅ |
| Webhook falso do WhatsApp | Segredo por canal na URL (só o hash fica no banco) + instância precisa bater | ✅ `rotas.test.ts` |
| Mensagem repetida / reenvio do webhook | Índice único `(canal_id, wa_message_id)` | ✅ |
| Dois clientes no mesmo horário | Constraint de exclusão no Postgres + idempotência | ✅ |
| Cron chamado por qualquer um | `Authorization: Bearer CRON_SECRET`, comparação em tempo constante | ✅ `rotas.test.ts` |
| OAuth do Google (CSRF / conta trocada) | `state` assinado com HMAC, validade de 10 min, confere usuário e empresa | ✅ `cripto.test.ts` |
| Cliente manipulando a IA (prompt injection) | Regras fixas no topo; ferramentas só enxergam o próprio cliente; empresa/cliente vêm do servidor, nunca do modelo; entradas validadas com zod | ✅ `agente.test.ts` |
| Nome do WhatsApp com instruções | Vira uma linha de até 40 caracteres, sem marcação | ✅ `prompt.test.ts` |
| Texto da empresa "fugindo" do bloco de configuração | Tags removidas | ✅ `prompt.test.ts` |
| Custo/abuso (cliente mandando mensagem sem parar) | Máx. 30 respostas da IA por conversa por hora; depois passa para a equipe e avisa | — (lógica no worker) |
| Custo/abuso no "Testar a IA" (cadastro aberto) | Máx. 40 respostas por **empresa** por hora, contadas em `uso_ia` ("Recomeçar" não zera) | — (04/12/2026) |
| Tela da equipe à vista na recepção | Só primeiro nome do cliente e serviço, nunca telefone | ✅ `dia-da-equipe.test.ts` |
| Falha ao enviar resposta | Não chama a IA de novo em loop; marca erro para a equipe ver | — |
| Clickjacking, sniffing, vazamento de URL, script de terceiros | Cabeçalhos CSP (sem nonce), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS | — |
| Erro interno na tela | Falha da Evolution mostra mensagem genérica; detalhe só no log | — |
| Dependências | `npm audit`: 0 vulnerabilidades (override de `@stablelib/ed25519`) | — |
| XSS | React escapa tudo; nenhum `dangerouslySetInnerHTML` | — |
| Classificação da IA com formato inválido ou manipulada pelo cliente | Ferramenta *strict* + zod + `check` no banco; prompt manda ignorar instruções na mensagem; caso de injeção na avaliação | ✅ `classificador.test.ts`, `classificacoes.test.ts` |
| Painel reescrever/forjar classificação ou alerta | Sem política de insert; update só das colunas `resolvido_em`/`resolvido_por`, RLS por empresa | ✅ `classificacoes.test.ts` |
| Chave Pix da empresa "fugindo" do prompt | Tags removidas, até 140 caracteres; Pix só é aceito pelo código se houver chave; IA nunca confirma pagamento | ✅ `prompt.test.ts`, `regras.test.ts` |
| IA fora do ar | Mensagem fica pendente; retentativa com espera crescente; alerta na 2ª falha; erro só depois de 24 h | ✅ `resiliencia.test.ts` |
| LGPD | Aviso de atendimento automatizado; a IA não pede CPF, cartão, endereço nem dados de saúde | ✅ (prompt) |

## Riscos que continuam (aceitos ou para depois)

1. **Evolution API não é oficial**: o WhatsApp pode bloquear o número. Aceito pelo dono do projeto.
2. **Segredo do webhook na URL**: aparece em logs de acesso da Vercel/Evolution. Se vazar, gere outro em
   *WhatsApp e Google → Gerar novo QR Code* (o segredo antigo para de funcionar).
3. **Sem limite de tentativas no login** além do que o Supabase já faz (Auth → Rate Limits). Revise lá.
4. **Atendente (papel)**: hoje todo membro é dono; não há convite de funcionários nem papéis.
5. **Backup**: Supabase grátis não faz backup diário com restauração; considere o plano Pro em produção.
6. **"Confirm email" desligado no Supabase**: ligar antes de clientes reais (também protege o `/admin`).
7. **Tela da equipe exige login de dono** no PC da recepção; próximo passo: link só-leitura com token.
8. **Teste de invasão real** (pentest) com o sistema no ar ainda não foi feito.
