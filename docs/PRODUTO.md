# Iris Atende: contexto do produto (para marketing, landing page e vídeo)

> Resumo do produto e da marca para quem vai produzir material de apresentação (vídeo motion estilo SaaS, posts, anúncios).
> A parte técnica fica no `README.md` e no `CLAUDE.md`.

## Em uma frase
O Iris Atende coloca uma assistente de IA no WhatsApp da empresa. Ela responde os clientes, tira dúvidas e **marca, remarca e
cancela horários direto na agenda**, 24 horas por dia. O dono acompanha tudo por um painel.

## Para quem
Negócios com horário marcado que atendem pelo WhatsApp: salões de beleza, barbearias, clínicas odontológicas, estúdios
(estética, sobrancelha, tatuagem), consultórios.

**A dor:** a recepção vive no WhatsApp. Mensagem chega à noite, no fim de semana ou no meio de um atendimento. O cliente
espera, desiste e marca com o concorrente. Horário marcado em dobro, faltas, cliente que esquece.

## Como funciona (3 passos)
1. **Conecte o WhatsApp**: lê um QR Code com o celular da empresa. O número continua o mesmo.
2. **Cadastre o negócio**: serviços, preços, duração, profissionais, horários e o tom da conversa.
3. **A Iris atende e agenda**: oferece horários livres, marca na hora e avisa a empresa a cada agendamento.

## Funcionalidades (o que mostrar)
| Recurso | O que é |
|---|---|
| Atendimento 24 h | Responde dúvidas de serviços, preços e horários, de dia ou de madrugada. |
| Agenda sem conflito | Dois clientes nunca caem no mesmo horário (conferido no banco a cada marcação). |
| Remarca e cancela | O próprio cliente resolve na conversa, dentro da antecedência que a empresa define. |
| Lembrete | 2, 12, 24 ou 48 h antes; o cliente confirma presença respondendo. |
| Você assume quando quiser | Painel com todas as conversas; se a equipe responde pelo celular, a IA sai daquela conversa. |
| Alertas | Reclamação ou pedido para falar com uma pessoa vira alerta no painel. |
| Google Agenda | Horários vão para o Google Agenda; compromissos de lá bloqueiam o horário. |
| Tela da equipe | O dia de cada profissional numa tela para deixar aberta no PC ou na TV. |
| Pix pela conversa | Cliente escolhe Pix ou pagar no local; a empresa confere e marca "Pix recebido". |
| Agendamento pela equipe | Cliente que ligou ou que já estava na agenda antiga; com repetição semanal (ex.: o banho do pet toda semana). |
| Relatório do mês | Agendamentos, faltas, mensagens recebidas, respostas da IA, alertas, serviços e horários mais procurados. |
| Equipe | Até 10 logins por empresa (dono e atendentes). |
| Simulador | Testar a IA como se fosse um cliente, antes de ligar no WhatsApp. |
| Aviso de WhatsApp caído | E-mail e faixa vermelha no painel se a conexão cair. |

## Preço
- **Três planos por tipo de negócio** (valores padrão; os reais ficam em `cobranca_config` e podem mudar):
  - **Serviços, R$ 149/mês**: salão, barbearia, clínica, estúdio (agenda por profissional).
  - **Reservas, R$ 149/mês**: pousada, hotel, restaurante (quartos por diária e mesas por horário).
  - **Completo, R$ 199/mês**: os dois juntos.
- Escolhido no cadastro e trocado na tela Assinatura (só o dono).
- **7 dias grátis**, sem cartão para testar.
- Sem taxa de instalação, sem fidelidade; cancela pelo painel.

## Diferenciais para destacar
- Agenda de verdade, não só respostas automáticas: a IA marca, remarca e cancela.
- Nunca marca em dobro.
- Usa o número que a empresa já tem.
- A empresa continua no controle (assume a conversa quando quiser).
- Aviso de atendimento automatizado ao cliente (LGPD); não pede dados de saúde.

## Marca e visual (desde 12/2026)
- **Nome:** Iris Atende. Logo: uma íris estilizada (três pétalas e um caule), em `src/app/Marca.tsx` e `src/app/icon.svg`.
- **Fonte:** Figtree (títulos pesados 700–800, tracking negativo).
- **Paleta:**

| Nome | Hex | Uso |
|---|---|---|
| onyx | `#0b090a` | fundo escuro do herói, texto principal |
| carbon-black | `#161a1d` | lateral do painel, cartões escuros, botão principal |
| dark-garnet | `#660708` | gradiente da chamada final |
| mahogany-red | `#a4161a` | cor da marca: botão de destaque, links |
| mahogany-red-2 | `#ba181b` | hover do destaque, erros |
| strawberry-red | `#e5383b` | realces: pétalas do logo, palavra em destaque, contadores |
| silver | `#b1a7a6` | texto secundário em fundo escuro |
| dust-grey | `#d3d3d3` | bordas, texto em fundo escuro |
| white-smoke | `#f5f3f4` | fundo das telas claras |
| white | `#ffffff` | cartões |

- **Estilo:** fundo escuro com brilho vermelho suave (gradiente radial), cartões brancos arredondados (12–20 px), muito
  respiro. Movimento curto e firme (ease-out forte `cubic-bezier(0.23, 1, 0.32, 1)`), entradas que sobem 14 px com fade.

## Tom de voz
Português do Brasil, direto e próximo, sem jargão técnico ("IA" sim, "LLM" não). Fala com o dono do negócio:
"enquanto você atende quem está na cadeira".

## Cena-chave para vídeo (já usada na landing)
Conversa no WhatsApp do "Studio Bella" (nome fictício), às 21h47:
- Cliente: "Oi! Tem horário pra corte amanhã à tarde?"
- Iris: "Oi, Camila! Amanhã tenho 14h, 15h30 e 17h com a Ju. Qual fica melhor?"
- Cliente: "15h30"
- Iris: "Pronto! Corte feminino amanhã, quinta, às 15h30 com a Ju. Te mando um lembrete antes."
- Notificação para o dono: "Novo agendamento · Camila · Corte feminino · qui 15h30 · Ju"

Ideia de roteiro (30–45 s): dor (mensagens chegando à noite, sem resposta) → a Iris responde e marca → horário aparece na
agenda e no Google Agenda → lembrete no dia anterior, cliente confirma → painel com conversas, alertas e relatório do mês →
"7 dias grátis · a partir de R$ 149/mês" → logo + endereço do site.

## Telas para capturar
- `/` landing page
- `/painel` (início com passos), `/painel/conversas`, `/painel/agenda`, `/painel/alertas`, `/painel/relatorio`
- `/painel/simulador`
- `/equipe` (tela da equipe para TV)
