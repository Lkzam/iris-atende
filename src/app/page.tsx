import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { Marca } from "@/app/Marca";
import { Rodape } from "@/app/Documento";
import { PLANOS, type Plano } from "@/lib/acesso";
import "./landing.css";

export const metadata: Metadata = {
  title: { absolute: "Iris Atende · Atendimento e agendamento automático pelo WhatsApp" },
  description:
    "A Iris responde seus clientes no WhatsApp, tira dúvidas e marca horários, reservas de quarto e de mesa direto na sua agenda, 24 horas por dia. Para salões, barbearias, clínicas, pousadas e restaurantes.",
};

// Valores padrão da cobrança (iguais aos das migrações 0008 e 0016). O preço de verdade vem de cobranca_config:
// um módulo (Serviços ou Reservas) = valor_mensal_centavos; Completo = valor_completo_centavos.
const PADRAO = { umModulo: 14900, completo: 19900, diasTeste: 7 };

async function precoAtual(): Promise<typeof PADRAO> {
  try {
    const { data } = await supabaseAdmin()
      .from("cobranca_config")
      .select("valor_mensal_centavos, valor_completo_centavos, dias_teste")
      .maybeSingle();
    if (!data) return PADRAO;
    return {
      umModulo: data.valor_mensal_centavos ?? PADRAO.umModulo,
      completo: data.valor_completo_centavos ?? PADRAO.completo,
      diasTeste: data.dias_teste ?? PADRAO.diasTeste,
    };
  } catch {
    return PADRAO;
  }
}

// O que cada plano faz, para a landing (nomes e módulos vêm de PLANOS em lib/acesso).
const DETALHE_PLANO: Record<Plano, { para: string; itens: string[] }> = {
  servicos: {
    para: "Salão, barbearia, clínica, estúdio",
    itens: ["Agenda por profissional", "Marca, remarca e cancela horários", "Lembrete e confirmação de presença"],
  },
  reservas: {
    para: "Pousada, hotel, restaurante",
    itens: ["Reserva de quartos por diária", "Reserva de mesas por horário", "Sinal por Pix opcional nas diárias"],
  },
  completo: {
    para: "Quem faz os dois",
    itens: ["Tudo do plano Serviços", "Tudo do plano Reservas", "Ex.: hotel com spa, restaurante com eventos"],
  },
};

async function estaLogado(): Promise<boolean> {
  try {
    const { data } = await (await supabaseUsuario()).auth.getUser();
    return Boolean(data.user);
  } catch {
    return false;
  }
}

const PASSOS = [
  {
    titulo: "Conecte o WhatsApp",
    texto: "Leia um QR Code com o celular da empresa. O número continua o mesmo que seus clientes já conhecem.",
  },
  {
    titulo: "Cadastre o seu negócio",
    texto: "Serviços, preços, duração, profissionais e horários. Você escolhe o tom da conversa e o que a IA pode fazer.",
  },
  {
    titulo: "A Iris atende e agenda",
    texto: "Ela responde, oferece horários livres e marca na hora, de dia ou de madrugada. Você recebe um aviso a cada horário.",
  },
];

const RECURSOS = [
  {
    titulo: "Agenda sem conflito",
    texto: "Dois clientes nunca caem no mesmo horário. A agenda é conferida no banco a cada marcação, com duração e folgas de cada profissional.",
  },
  {
    titulo: "Remarca e cancela pelo WhatsApp",
    texto: "O próprio cliente resolve na conversa, dentro da antecedência mínima que você definir.",
  },
  {
    titulo: "Lembrete antes do horário",
    texto: "2, 12, 24 ou 48 horas antes. O cliente confirma presença respondendo a mensagem, e você vê isso na agenda.",
  },
  {
    titulo: "Você assume quando quiser",
    texto: "Acompanhe todas as conversas no painel. Respondeu pelo celular? A IA sai de cena naquela conversa.",
  },
  {
    titulo: "Alertas do que importa",
    texto: "Reclamação, pedido para falar com alguém ou assunto delicado viram alerta no painel para a sua equipe.",
  },
  {
    titulo: "Google Agenda",
    texto: "Os horários aparecem no seu Google Agenda, e seus compromissos de lá bloqueiam a agenda do atendimento.",
  },
  {
    titulo: "Tela da equipe",
    texto: "O dia de cada profissional numa tela para deixar aberta no computador ou na TV do salão.",
  },
  {
    titulo: "Pix pela conversa",
    texto: "O cliente escolhe pagar por Pix ou no local. Você confere no banco e marca como recebido.",
  },
  {
    titulo: "Relatório do mês",
    texto: "Agendamentos, faltas, mensagens atendidas pela IA, serviços e horários mais procurados.",
  },
];

const INCLUSO = [
  "WhatsApp da sua empresa conectado",
  "Atendimento 24 horas",
  "Painel com conversas e alertas",
  "Até 10 pessoas da equipe, cada uma com as telas que você liberar",
  "Google Agenda",
  "Relatório do mês",
];

const DUVIDAS = [
  {
    p: "Preciso de um número novo?",
    r: "Não. A Iris usa o WhatsApp que a sua empresa já tem, conectado por QR Code, como no WhatsApp Web.",
  },
  {
    p: "E se o cliente quiser falar com uma pessoa?",
    r: "A Iris percebe, avisa a sua equipe no painel e para de responder naquela conversa. Você continua pelo celular normalmente.",
  },
  {
    p: "Ela pode marcar dois clientes no mesmo horário?",
    r: "Não. Cada marcação é conferida no banco de dados no momento em que acontece, então um horário só pode ser de um cliente.",
  },
  {
    p: "Posso testar antes de colocar no WhatsApp?",
    r: "Pode. O painel tem um simulador: você conversa com a Iris como se fosse um cliente, com os seus serviços e horários, sem enviar nada para ninguém.",
  },
  {
    p: "E os dados dos meus clientes?",
    r: "Cada empresa só enxerga os próprios dados. O cliente é avisado de que está falando com um atendimento automático, e a Iris não pede dados de saúde.",
  },
  {
    p: "Posso trocar de plano depois?",
    r: "Pode. Você escolhe o plano no cadastro e troca quando quiser na tela Assinatura do painel. O valor muda a partir da próxima cobrança.",
  },
  {
    p: "Tem fidelidade?",
    r: "Não. A assinatura é mensal e você cancela pelo próprio painel quando quiser.",
  },
];

export default async function Inicio() {
  // Quem já está logado vai direto para o painel. O redirect fica fora do try (ele funciona lançando um erro).
  if (await estaLogado()) redirect("/painel");
  const preco = await precoAtual();
  const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const valorDo = (p: Plano) => moeda.format((p === "completo" ? preco.completo : preco.umModulo) / 100);

  return (
    <div className="lp">
      <header className="lp-topo">
        <div className="lp-largura lp-topo-dentro">
          <Link href="/" className="lp-marca" aria-label="Iris Atende, página inicial">
            <Marca />
          </Link>
          <nav className="lp-nav" aria-label="Seções">
            <a href="#como-funciona">Como funciona</a>
            <a href="#recursos">Recursos</a>
            <a href="#preco">Preço</a>
            <a href="#duvidas">Dúvidas</a>
          </nav>
          <div className="lp-topo-acoes">
            <Link href="/entrar" className="lp-entrar">
              Entrar
            </Link>
            <Link href="/entrar?modo=criar" className="botao destaque lp-botao-p">
              Testar grátis
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-heroi">
          <div className="lp-largura lp-heroi-grade">
            <div className="lp-heroi-texto">
              <p className="lp-selo lp-entra" style={{ "--atraso": "0ms" } as React.CSSProperties}>
                Para salões, clínicas, pousadas e restaurantes
              </p>
              <h1 className="lp-entra" style={{ "--atraso": "60ms" } as React.CSSProperties}>
                Seu WhatsApp atendendo e <span className="lp-realce">marcando horários</span> sozinho, 24 horas por dia.
              </h1>
              <p className="lp-sub lp-entra" style={{ "--atraso": "180ms" } as React.CSSProperties}>
                A Iris responde seus clientes, tira dúvidas sobre serviços e preços e marca, remarca ou cancela direto na
                sua agenda. Você acompanha tudo por um painel e assume a conversa quando quiser.
              </p>
              <div className="lp-cta lp-entra" style={{ "--atraso": "260ms" } as React.CSSProperties}>
                <Link href="/entrar?modo=criar" className="botao destaque lp-botao-g">
                  Começar {preco.diasTeste} dias grátis
                </Link>
                <Link href="/entrar" className="botao lp-botao-g lp-botao-contorno">
                  Já tenho conta
                </Link>
              </div>
              <p className="lp-nota lp-entra" style={{ "--atraso": "320ms" } as React.CSSProperties}>
                Sem cartão para testar · a partir de {valorDo("servicos")}/mês · cancele quando quiser
              </p>
            </div>

            <div className="lp-celular" aria-label="Exemplo de conversa no WhatsApp" role="img">
              <div className="lp-celular-topo">
                <span className="lp-avatar" aria-hidden>
                  SB
                </span>
                <div>
                  <strong>Studio Bella</strong>
                  <span>online</span>
                </div>
              </div>
              <div className="lp-chat" aria-hidden>
                <p className="lp-msg cliente" style={{ "--atraso": "500ms" } as React.CSSProperties}>
                  Oi! Tem horário pra corte amanhã à tarde?
                  <time>21:47</time>
                </p>
                <p className="lp-msg iris" style={{ "--atraso": "1100ms" } as React.CSSProperties}>
                  Oi, Camila! Amanhã tenho 14h, 15h30 e 17h com a Ju. Qual fica melhor?
                  <time>21:47</time>
                </p>
                <p className="lp-msg cliente" style={{ "--atraso": "1800ms" } as React.CSSProperties}>
                  15h30
                  <time>21:48</time>
                </p>
                <p className="lp-msg iris" style={{ "--atraso": "2400ms" } as React.CSSProperties}>
                  Pronto! Corte feminino amanhã, quinta, às 15h30 com a Ju. Te mando um lembrete antes.
                  <time>21:48</time>
                </p>
              </div>
              <div className="lp-aviso-dono" style={{ "--atraso": "3000ms" } as React.CSSProperties} aria-hidden>
                <span className="lp-ponto" />
                <div>
                  <strong>Novo agendamento</strong>
                  <span>Camila · Corte feminino · qui 15h30 · Ju</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-faixa-numeros" aria-label="Destaques">
          <div className="lp-largura lp-numeros">
            <div>
              <strong>24 h</strong>
              <span>atendendo, inclusive fim de semana</span>
            </div>
            <div>
              <strong>0</strong>
              <span>horários marcados em dobro</span>
            </div>
            <div>
              <strong>1 painel</strong>
              <span>conversas, agenda, alertas e relatório</span>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="lp-secao">
          <div className="lp-largura">
            <p className="lp-sobretitulo">Como funciona</p>
            <h2>Pronto para atender no mesmo dia</h2>
            <ol className="lp-passos">
              {PASSOS.map((p, i) => (
                <li key={p.titulo}>
                  <span className="lp-num">{i + 1}</span>
                  <h3>{p.titulo}</h3>
                  <p>{p.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="recursos" className="lp-secao lp-secao-clara">
          <div className="lp-largura">
            <p className="lp-sobretitulo">Recursos</p>
            <h2>Tudo o que a sua recepção faz no WhatsApp</h2>
            <p className="lp-intro">
              A Iris segue os seus serviços, preços e horários reais. As regras de agendamento ficam no sistema, não na
              conversa: ela não inventa horário nem preço.
            </p>
            <div className="lp-recursos">
              {RECURSOS.map((r) => (
                <article key={r.titulo} className="lp-recurso">
                  <h3>{r.titulo}</h3>
                  <p>{r.texto}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="preco" className="lp-secao">
          <div className="lp-largura">
            <div className="lp-preco-topo">
              <p className="lp-sobretitulo">Preço</p>
              <h2>Escolha pelo seu tipo de negócio</h2>
              <p className="lp-intro">
                Sem taxa de instalação e sem fidelidade. Teste por {preco.diasTeste} dias com o seu WhatsApp de verdade, sem
                cartão, e troque de plano quando quiser.
              </p>
            </div>
            <div className="lp-planos">
              {PLANOS.map((p) => (
                <div key={p.id} className={`lp-plano${p.id === "completo" ? " lp-plano-destaque" : ""}`}>
                  {p.id === "completo" && <span className="lp-plano-selo">Serviços + Reservas</span>}
                  <p className="lp-plano-nome">{p.nome}</p>
                  <p className="lp-plano-para">{DETALHE_PLANO[p.id].para}</p>
                  <p className="lp-plano-valor">
                    <strong>{valorDo(p.id)}</strong>
                    <span>/mês</span>
                  </p>
                  <ul>
                    {DETALHE_PLANO[p.id].itens.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                  <Link
                    href="/entrar?modo=criar"
                    className={`botao lp-botao-g lp-largo${p.id === "completo" ? " destaque" : " lp-botao-plano"}`}
                  >
                    Testar {preco.diasTeste} dias grátis
                  </Link>
                </div>
              ))}
            </div>
            <div className="lp-incluso">
              <p className="lp-incluso-titulo">Em todos os planos</p>
              <ul>
                {INCLUSO.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
              <p className="lp-plano-rodape">Pagamento mensal pelo painel. Cancele quando quiser.</p>
            </div>
          </div>
        </section>

        <section id="duvidas" className="lp-secao lp-secao-clara">
          <div className="lp-largura lp-estreito">
            <p className="lp-sobretitulo">Dúvidas</p>
            <h2>Perguntas frequentes</h2>
            <div className="lp-duvidas">
              {DUVIDAS.map((d) => (
                <details key={d.p}>
                  <summary>{d.p}</summary>
                  <p>{d.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-largura lp-final-dentro">
            <h2>Deixe a Iris cuidar do WhatsApp enquanto você atende quem está na cadeira.</h2>
            <Link href="/entrar?modo=criar" className="botao destaque lp-botao-g">
              Começar {preco.diasTeste} dias grátis
            </Link>
          </div>
        </section>
      </main>

      <Rodape />
    </div>
  );
}
