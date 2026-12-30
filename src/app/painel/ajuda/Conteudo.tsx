import Link from "next/link";
import { EMAIL_SUPORTE } from "@/lib/suporte";
import { VIDEO_TREINAMENTO } from "@/lib/treinamento";
import { Treinamento } from "./Treinamento";

/* ------------------------------------------------------------------------------------------------
   Tela de ajuda: explica o painel para quem nunca usou. Tudo estático (não lê dados da empresa).
   As imagens em /public/ajuda são prints com nomes e telefones tarjados.
------------------------------------------------------------------------------------------------- */

type Ramo = { titulo: string; cor: string; lado: "esq" | "dir"; y: number; filhos: { nome: string; ancora: string }[] };

const RAMOS: Ramo[] = [
  {
    titulo: "1. Configurar",
    cor: "var(--acao)",
    lado: "esq",
    y: 140,
    filhos: [
      { nome: "Serviços e preços", ancora: "servicos" },
      { nome: "Profissionais e horários", ancora: "profissionais" },
      { nome: "Comportamento da IA", ancora: "ia" },
      { nome: "Testar a IA", ancora: "simulador" },
    ],
  },
  {
    titulo: "2. Conectar",
    cor: "var(--ok)",
    lado: "dir",
    y: 65,
    filhos: [
      { nome: "WhatsApp da empresa", ancora: "whatsapp" },
      { nome: "Google Agenda", ancora: "google" },
      { nome: "Dados da empresa", ancora: "empresa" },
    ],
  },
  {
    titulo: "3. Dia a dia",
    cor: "var(--escuro)",
    lado: "esq",
    y: 400,
    filhos: [
      { nome: "Início", ancora: "inicio" },
      { nome: "Conversas", ancora: "conversas" },
      { nome: "Agenda", ancora: "agenda" },
      { nome: "Alertas", ancora: "alertas" },
      { nome: "Tela da equipe", ancora: "equipe" },
    ],
  },
  {
    titulo: "4. Acompanhar",
    cor: "var(--alerta)",
    lado: "dir",
    y: 196,
    filhos: [
      { nome: "Relatório do mês", ancora: "relatorio" },
      { nome: "Usuários", ancora: "usuarios" },
      { nome: "Assinatura", ancora: "assinatura" },
    ],
  },
  {
    titulo: "5. Reservas",
    cor: "var(--destaque)",
    lado: "dir",
    y: 405,
    filhos: [
      { nome: "Pousada: como funciona", ancora: "pousada" },
      { nome: "Quartos", ancora: "quartos" },
      { nome: "Reservas (quartos)", ancora: "reservas" },
      { nome: "Restaurante: como funciona", ancora: "restaurante" },
      { nome: "Mesas", ancora: "mesas" },
      { nome: "Reservas de mesa", ancora: "reservas-mesa" },
    ],
  },
];

/** Mapa mental do painel em SVG: centro → 4 ramos → telas (cada tela é um link para a explicação). */
function MapaMental() {
  const L = 960;
  const A = 540;
  const cx = L / 2;
  const cy = A / 2;
  return (
    <svg className="mapa-mental" viewBox={`0 0 ${L} ${A}`} role="img" aria-labelledby="mapa-titulo">
      <title id="mapa-titulo">Mapa mental do painel: configurar, conectar, dia a dia, acompanhar e, para pousadas e restaurantes, as reservas</title>
      {RAMOS.map((r) => {
        const bx = r.lado === "esq" ? 330 : L - 330;
        const fx = r.lado === "esq" ? 120 : L - 120;
        const passo = 46;
        const topo = r.y - ((r.filhos.length - 1) * passo) / 2;
        return (
          <g key={r.titulo}>
            <path
              d={`M${cx} ${cy} C ${(cx + bx) / 2} ${cy}, ${(cx + bx) / 2} ${r.y}, ${bx} ${r.y}`}
              fill="none"
              stroke={r.cor}
              strokeWidth="3"
              opacity=".55"
            />
            {r.filhos.map((f, i) => {
              const fy = topo + i * passo;
              return (
                <g key={f.ancora}>
                  <path
                    d={`M${bx} ${r.y} C ${(bx + fx) / 2} ${r.y}, ${(bx + fx) / 2} ${fy}, ${fx + (r.lado === "esq" ? 100 : -100)} ${fy}`}
                    fill="none"
                    stroke={r.cor}
                    strokeWidth="1.6"
                    opacity=".4"
                  />
                  <a href={`#${f.ancora}`} className="mapa-folha">
                    <rect x={fx - 100} y={fy - 17} width="200" height="34" rx="17" fill="#fff" stroke={r.cor} strokeWidth="1.4" />
                    <text x={fx} y={fy + 5} textAnchor="middle" fontSize="14" fill="var(--texto)">
                      {f.nome}
                    </text>
                  </a>
                </g>
              );
            })}
            <rect x={bx - 78} y={r.y - 22} width="156" height="44" rx="12" fill={r.cor} />
            <text x={bx} y={r.y + 6} textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">
              {r.titulo}
            </text>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="62" fill="var(--escuro)" />
      <circle cx={cx} cy={cy} r="70" fill="none" stroke="var(--destaque)" strokeWidth="2" strokeDasharray="4 6" />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="17" fontWeight="700" fill="#fff">
        Seu painel
      </text>
      <text x={cx} y={cy + 18} textAnchor="middle" fontSize="13" fill="var(--silver)">
        Iris Atende
      </text>
    </svg>
  );
}

/** Versão em lista do mapa mental, para celular (o SVG fica pequeno demais). */
function MapaLista() {
  return (
    <ul className="mapa-lista">
      {RAMOS.map((r) => (
        <li key={r.titulo} style={{ borderColor: r.cor }}>
          <strong>{r.titulo}</strong>
          <div>
            {r.filhos.map((f) => (
              <a key={f.ancora} href={`#${f.ancora}`}>
                {f.nome}
              </a>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

const JORNADA = [
  { icone: "💬", titulo: "Cliente chama", texto: "Manda mensagem no WhatsApp da empresa, a qualquer hora." },
  { icone: "✨", titulo: "IA responde", texto: "Tira dúvidas com o que você escreveu em Serviços e Comportamento da IA." },
  { icone: "🗓️", titulo: "Escolhe horário", texto: "A IA só oferece horários livres de quem faz o serviço." },
  { icone: "✅", titulo: "Confirma", texto: "Repete o resumo e só agenda depois do “sim” do cliente." },
  { icone: "📲", titulo: "Você é avisado", texto: "Aparece na Agenda, no Google e chega um aviso no WhatsApp de avisos." },
  { icone: "⏰", titulo: "Lembrete", texto: "Antes do horário, a IA lembra o cliente e pede confirmação." },
];

const RESERVA_MESA = [
  { icone: "💬", titulo: "Cliente pede", texto: "Diz o dia, o horário e quantas pessoas." },
  { icone: "🍽️", titulo: "IA consulta", texto: "Mostra só os horários com mesa livre que cabe o grupo." },
  { icone: "✅", titulo: "Confirma", texto: "Repete o resumo (dia, hora, pessoas), avisa a tolerância e só reserva depois do “sim”." },
  { icone: "📲", titulo: "Você é avisado", texto: "A reserva aparece em Reservas de mesa, no Google e no WhatsApp de avisos." },
  { icone: "⏰", titulo: "Lembrete", texto: "Antes do horário, a IA lembra o cliente e pede confirmação." },
  { icone: "🙋", titulo: "No dia", texto: "Marque “Veio” ou “Não veio”. Grupo grande vai direto para a equipe." },
];

const RESERVA = [
  { icone: "💬", titulo: "Cliente pede", texto: "Diz as datas de entrada e saída e quantas pessoas." },
  { icone: "🛏️", titulo: "IA consulta", texto: "Mostra só os quartos com vaga e que comportam o grupo, já com o valor total." },
  { icone: "✅", titulo: "Confirma", texto: "Repete o resumo (quarto, noites, valor) e só reserva depois do “sim”." },
  { icone: "📲", titulo: "Você é avisado", texto: "A reserva aparece em Reservas, no Google (dia inteiro) e no WhatsApp de avisos." },
  { icone: "💸", titulo: "Sinal (se ligado)", texto: "A IA manda o Pix; você confere e marca “Sinal recebido”." },
  { icone: "⏰", titulo: "Lembrete", texto: "Antes do check-in, a IA lembra o hóspede e pede confirmação." },
];

/** Diagrama Serviços × Profissionais: um serviço pode ter vários profissionais e vice-versa. */
function DiagramaServicos() {
  const servicos = ["Corte", "Escova", "Manicure"];
  const pros = ["Ana", "Bruno", "Carla"];
  const ligacoes: [number, number][] = [
    [0, 0],
    [0, 1],
    [1, 0],
    [2, 2],
  ];
  const y = (i: number) => 60 + i * 70;
  return (
    <svg className="diagrama" viewBox="0 0 560 250" role="img" aria-labelledby="diag-titulo">
      <title id="diag-titulo">Exemplo: Corte é feito por Ana e Bruno, Escova só pela Ana, Manicure só pela Carla</title>
      <text x="90" y="22" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--texto-2)">
        SERVIÇOS
      </text>
      <text x="470" y="22" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--texto-2)">
        PROFISSIONAIS
      </text>
      {ligacoes.map(([s, p]) => (
        <path
          key={`${s}-${p}`}
          d={`M170 ${y(s)} C 280 ${y(s)}, 280 ${y(p)}, 390 ${y(p)}`}
          fill="none"
          stroke="var(--acao)"
          strokeWidth="2.2"
          opacity=".6"
        />
      ))}
      {servicos.map((s, i) => (
        <g key={s}>
          <rect x="10" y={y(i) - 22} width="160" height="44" rx="10" fill="var(--acao-suave)" stroke="var(--acao-borda)" />
          <text x="90" y={y(i) + 5} textAnchor="middle" fontSize="15" fontWeight="600" fill="var(--acao-forte)">
            {s}
          </text>
        </g>
      ))}
      {pros.map((p, i) => (
        <g key={p}>
          <rect x="390" y={y(i) - 22} width="160" height="44" rx="22" fill="var(--escuro)" />
          <circle cx="414" cy={y(i)} r="13" fill="var(--destaque)" />
          <text x="414" y={y(i) + 5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">
            {p[0]}
          </text>
          <text x="480" y={y(i) + 5} textAnchor="middle" fontSize="15" fontWeight="600" fill="#fff">
            {p}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Exemplo de ocupação: 3 quartos casal, cada coluna é uma noite; a saída não conta como noite. */
function DiagramaOcupacao() {
  const noites = [
    { dia: "sex 10", ocupados: 1 },
    { dia: "sáb 11", ocupados: 3 },
    { dia: "dom 12", ocupados: 2 },
    { dia: "seg 13", ocupados: 0 },
  ];
  const total = 3;
  const x = (i: number) => 150 + i * 100;
  const cor = (n: number) =>
    n === 0
      ? { fundo: "var(--rebaixo)", texto: "var(--texto-2)" }
      : n >= total
        ? { fundo: "var(--perigo-suave)", texto: "var(--perigo)" }
        : { fundo: "var(--alerta-suave)", texto: "var(--alerta)" };
  return (
    <svg className="diagrama" viewBox="0 0 560 252" role="img" aria-labelledby="ocup-titulo">
      <title id="ocup-titulo">
        Exemplo com 3 quartos casal: sexta 1 de 3 ocupado, sábado lotado com 3 de 3, domingo 2 de 3, segunda livre. Uma reserva de
        sexta a domingo ocupa só as noites de sexta e sábado.
      </title>
      <text x="20" y="62" fontSize="14" fontWeight="700" fill="var(--texto)">
        Quarto casal
      </text>
      <text x="20" y="80" fontSize="12" fill="var(--texto-2)">
        3 quartos
      </text>
      {noites.map((n, i) => {
        const c = cor(n.ocupados);
        return (
          <g key={n.dia}>
            <text x={x(i) + 44} y="26" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--texto-2)">
              {n.dia}
            </text>
            <rect x={x(i)} y="40" width="88" height="46" rx="8" fill={c.fundo} />
            <text x={x(i) + 44} y="69" textAnchor="middle" fontSize="16" fontWeight="700" fill={c.texto}>
              {n.ocupados}/{total}
            </text>
          </g>
        );
      })}
      <text x={x(1) + 44} y="104" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--perigo)">
        lotado: a IA recusa
      </text>
      {/* Uma estadia de sexta a domingo */}
      <rect x={x(0)} y="132" width="188" height="34" rx="17" fill="var(--escuro)" />
      <text x={x(0) + 94} y="154" textAnchor="middle" fontSize="13" fontWeight="600" fill="#fff">
        Reserva: 2 noites
      </text>
      <line x1={x(2) + 6} y1="149" x2={x(2) + 80} y2="149" stroke="var(--texto-2)" strokeWidth="2" strokeDasharray="4 4" />
      <text x={x(0)} y="192" fontSize="13" fill="var(--texto-2)">
        Entrada: sexta, check-in a partir das 14h
      </text>
      <text x={x(0)} y="212" fontSize="13" fill="var(--texto-2)">
        Saída: domingo, check-out até 12h
      </text>
      <text x={x(0)} y="238" fontSize="13" fontWeight="600" fill="var(--texto)">
        O domingo fica livre para o próximo hóspede.
      </text>
    </svg>
  );
}

/** Desenho de uma mesa vista de cima, com as cadeiras em volta. */
function MesaDesenho({ x, y, lugares, estado }: { x: number; y: number; lugares: 2 | 4; estado: "ocupada" | "livre" | "escolhida" }) {
  const larg = lugares === 2 ? 60 : 76;
  const alt = 34;
  const fundo = estado === "ocupada" ? "var(--perigo-suave)" : estado === "escolhida" ? "var(--ok)" : "var(--superficie)";
  const borda = estado === "ocupada" ? "var(--perigo)" : estado === "escolhida" ? "var(--ok)" : "var(--texto-2)";
  const cadeiras =
    lugares === 2
      ? [
          [x - 9, y + alt / 2],
          [x + larg + 9, y + alt / 2],
        ]
      : [
          [x + 20, y - 9],
          [x + larg - 20, y - 9],
          [x + 20, y + alt + 9],
          [x + larg - 20, y + alt + 9],
        ];
  return (
    <g>
      {cadeiras.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="6" fill="var(--rebaixo)" stroke={borda} strokeWidth="1.2" />
      ))}
      <rect x={x} y={y} width={larg} height={alt} rx="8" fill={fundo} stroke={borda} strokeWidth="1.6" />
      {estado !== "livre" && (
        <text x={x + larg / 2} y={y + 22} textAnchor="middle" fontSize="11" fontWeight="700" fill={estado === "ocupada" ? "var(--perigo)" : "#fff"}>
          {estado === "ocupada" ? "ocupada" : "casal"}
        </text>
      )}
    </g>
  );
}

/** Diagrama do restaurante: menor mesa livre que cabe o grupo + tempo de mesa. */
function DiagramaMesas() {
  const hora = (h: number) => 150 + (h - 18) * 76; // eixo das 18h às 23h
  return (
    <svg className="diagrama" viewBox="0 0 560 300" role="img" aria-labelledby="mesas-titulo">
      <title id="mesas-titulo">
        Exemplo às 20h: as 3 mesas para 2 estão ocupadas, então o casal que pede 20h vai para a mesa para 4 que está livre. Embaixo, uma
        reserva das 19h segura a mesa por 2 horas e às 21h a mesa volta a ficar livre.
      </title>
      <text x="20" y="22" fontSize="13" fontWeight="700" fill="var(--texto)">
        Casal pede mesa às 20h
      </text>
      <text x="20" y="62" fontSize="14" fontWeight="700" fill="var(--texto)">
        Mesa para 2
      </text>
      <text x="20" y="80" fontSize="12" fill="var(--texto-2)">
        3 mesas
      </text>
      {[0, 1, 2].map((i) => (
        <MesaDesenho key={i} x={160 + i * 90} y={50} lugares={2} estado="ocupada" />
      ))}
      <text x="446" y="72" fontSize="12" fontWeight="700" fill="var(--perigo)">
        lotadas
      </text>
      <text x="20" y="134" fontSize="14" fontWeight="700" fill="var(--texto)">
        Mesa para 4
      </text>
      <text x="20" y="152" fontSize="12" fill="var(--texto-2)">
        2 mesas
      </text>
      <MesaDesenho x={160} y={122} lugares={4} estado="ocupada" />
      <MesaDesenho x={270} y={122} lugares={4} estado="escolhida" />
      <text x="362" y="138" fontSize="12" fontWeight="700" fill="var(--ok)">
        ← a IA põe o casal aqui
      </text>
      <text x="362" y="154" fontSize="12" fill="var(--texto-2)">
        (menor mesa livre que cabe)
      </text>

      {/* Tempo de mesa */}
      <text x="20" y="214" fontSize="14" fontWeight="700" fill="var(--texto)">
        Tempo de mesa
      </text>
      <text x="20" y="232" fontSize="12" fill="var(--texto-2)">
        padrão 2 horas
      </text>
      <line x1={hora(18)} y1="250" x2={hora(23)} y2="250" stroke="var(--linha)" strokeWidth="2" />
      {[18, 19, 20, 21, 22, 23].map((h) => (
        <g key={h}>
          <line x1={hora(h)} y1="245" x2={hora(h)} y2="255" stroke="var(--texto-2)" strokeWidth="1.2" />
          <text x={hora(h)} y="272" textAnchor="middle" fontSize="12" fill="var(--texto-2)">
            {h}h
          </text>
        </g>
      ))}
      <rect x={hora(19)} y="200" width={hora(21) - hora(19)} height="32" rx="16" fill="var(--escuro)" />
      <text x={(hora(19) + hora(21)) / 2} y="221" textAnchor="middle" fontSize="13" fontWeight="600" fill="#fff">
        Reserva das 19h
      </text>
      <rect x={hora(21) + 4} y="200" width={hora(23) - hora(21) - 4} height="32" rx="16" fill="none" stroke="var(--ok)" strokeWidth="1.6" strokeDasharray="5 4" />
      <text x={(hora(21) + hora(23)) / 2 + 2} y="221" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--ok)">
        livre de novo
      </text>
      <text x="20" y="294" fontSize="12" fill="var(--texto-2)">
        A tolerância de atraso (padrão 15 min) conta dentro dessas 2 horas.
      </text>
    </svg>
  );
}

type Tela = { ancora: string; nome: string; href: string; img?: string; serve: string; dicas: string[] };

const TELAS: { grupo: string; telas: Tela[] }[] = [
  {
    grupo: "Configurar",
    telas: [
      {
        ancora: "servicos",
        nome: "Serviços e preços",
        href: "/painel/servicos",
        img: "/ajuda/servicos.png",
        serve: "A lista do que a empresa oferece, com duração e preço. A IA só fala dos serviços que estão aqui.",
        dicas: [
          "Cadastre quantos serviços quiser. A duração define o tamanho do horário na agenda.",
          "Dá para atender vários ao mesmo tempo? Marque “Aceita mais de um cliente no mesmo horário” e diga até quantos (ex.: lavagem simples, até 5 carros).",
          "Preço pode ser fixo, “a partir de” ou “sob orçamento”.",
          "Desativar um serviço tira ele do atendimento sem apagar o histórico.",
        ],
      },
      {
        ancora: "profissionais",
        nome: "Profissionais e horários",
        href: "/painel/profissionais",
        img: "/ajuda/profissionais.png",
        serve: "Quem atende, quais serviços cada um faz e o expediente de cada dia da semana. Também é onde ficam folgas e feriados.",
        dicas: [
          "Marque em “Serviços que faz” os serviços de cada pessoa. Quem não tem o serviço marcado nunca aparece para ele.",
          "Expediente no formato 09:00-12:00, 13:00-18:00. Dia vazio = folga.",
          "Em “Folgas, feriados e bloqueios” você fecha um período para uma pessoa ou para todos. Em “Todos”, escolha se fecha tudo (agenda, quartos e mesas) ou só uma parte.",
          "Com o “WhatsApp para avisos” preenchido, o profissional recebe no celular o aviso de cada horário marcado, remarcado ou cancelado com ele.",
        ],
      },
      {
        ancora: "ia",
        nome: "Comportamento da IA",
        href: "/painel/ia",
        img: "/ajuda/ia.png",
        serve: "O jeito da IA falar e o que ela sabe da empresa: nome da assistente, tom de voz, boas-vindas, perguntas frequentes e regras.",
        dicas: [
          "Escreva no campo de perguntas frequentes tudo o que os clientes costumam perguntar (estacionamento, formas de pagamento, etc.).",
          "Aqui (e no Início) você liga e desliga a IA. Ela só liga com o WhatsApp da empresa conectado.",
          "O lembrete antes do horário também se configura aqui.",
        ],
      },
      {
        ancora: "simulador",
        nome: "Testar a IA",
        href: "/painel/simulador",
        img: "/ajuda/simulador.png",
        serve: "Um WhatsApp de mentira para você conversar com a IA como se fosse um cliente, antes de ligar para valer.",
        dicas: ["Nada do teste é gravado na agenda nem enviado a ninguém.", "Teste de novo sempre que mudar serviços, horários ou o comportamento da IA."],
      },
    ],
  },
  {
    grupo: "Pousada (reservas por diária)",
    telas: [
      {
        ancora: "quartos",
        nome: "Quartos",
        href: "/painel/quartos",
        serve: "Os tipos de quarto da hospedagem, quantos você tem de cada um, a diária e quantas pessoas cabem. Embaixo ficam as regras: check-in, check-out, mínimo de noites e sinal.",
        dicas: [
          "Cadastre o tipo, não cada quarto: “Quarto casal”, quantidade 4. A IA reserva até 4 na mesma noite.",
          "A descrição é o que a IA conta ao cliente: cama, ar-condicionado, vista, café da manhã.",
          "Desmarque “Ativo” para tirar um tipo de quarto das ofertas sem apagar as reservas dele.",
          "Recesso ou reforma: em “Dias em que a pousada fecha” você fecha só a pousada; o restaurante e a agenda continuam abertos.",
        ],
      },
      {
        ancora: "reservas",
        nome: "Reservas",
        href: "/painel/reservas",
        serve: "A ocupação de cada noite (ex.: 3/4 = 3 de 4 quartos ocupados), a lista das próximas reservas e o formulário de reserva manual.",
        dicas: [
          "Reserva que chegou por telefone, balcão, Booking ou Airbnb: cadastre aqui para a IA não vender a mesma vaga.",
          "Use “Ir para” para abrir direto uma data, sem clicar em “Próximo” várias vezes. Dia fechado aparece riscado.",
          "Com sinal ligado, confira o Pix no banco e clique em “Sinal recebido”.",
          "Depois da estadia, marque “Concluída” ou “Não veio”.",
        ],
      },
    ],
  },
  {
    grupo: "Restaurante (reserva de mesa)",
    telas: [
      {
        ancora: "mesas",
        nome: "Mesas",
        href: "/painel/mesas",
        serve: "Os tamanhos de mesa e quantas você tem de cada, os horários em que aceita reserva em cada dia da semana e as regras: tempo de mesa, tolerância de atraso e tamanho máximo de grupo.",
        dicas: [
          "Cadastre o tamanho, não cada mesa: “Mesa para 4”, quantidade 5. A IA reserva até 5 no mesmo horário.",
          "Escolha o primeiro e o último horário em que alguém pode chegar; use o 2º turno se abre no almoço e no jantar. Dia sem horário = fechado.",
          "Feriado ou evento: em “Dias em que o restaurante fecha” você fecha só o restaurante; a pousada continua aceitando reserva.",
          "Separe algumas mesas para quem chega sem reserva: cadastre só as que podem ser reservadas.",
        ],
      },
      {
        ancora: "reservas-mesa",
        nome: "Reservas de mesa",
        href: "/painel/reservas-mesa",
        serve: "O dia escolhido com a ocupação de cada tamanho de mesa por horário (ex.: 2/5 = 2 de 5 mesas ocupadas), a lista de reservas e o formulário de reserva manual.",
        dicas: [
          "Reserva que chegou por telefone ou no balcão: cadastre aqui para a IA não oferecer a mesma mesa.",
          "Use “Ir para” para abrir direto um dia, sem clicar em “Próximo” várias vezes.",
          "Grupo grande que a equipe combinou também entra aqui: no painel não há limite de grupo.",
          "Depois do horário, marque “Veio” ou “Não veio” para acompanhar quem falta.",
        ],
      },
    ],
  },
  {
    grupo: "Dia a dia",
    telas: [
      {
        ancora: "inicio",
        nome: "Início",
        href: "/painel",
        img: "/ajuda/inicio.png",
        serve: "O resumo do dia: primeiros passos que faltam, próximos agendamentos e se o WhatsApp e o Google estão conectados.",
        dicas: ["Enquanto a lista “Primeiros passos” aparecer, ainda falta alguma configuração."],
      },
      {
        ancora: "conversas",
        nome: "Conversas",
        href: "/painel/conversas",
        img: "/ajuda/conversas.png",
        serve: "Todas as conversas do WhatsApp, com o que o cliente e a IA falaram.",
        dicas: [
          "“Assumir conversa” faz a IA parar de responder aquele cliente; “Devolver para a IA” liga de novo.",
          "Se você responder um cliente pelo celular, a IA fica quieta nessa conversa por 12 horas sozinha.",
        ],
      },
      {
        ancora: "agenda",
        nome: "Agenda",
        href: "/painel/agenda",
        img: "/ajuda/agenda.png",
        serve: "Os agendamentos de cada dia, de todos os profissionais.",
        dicas: [
          "Depois do horário, marque “Concluído” ou “Faltou”. Isso alimenta o relatório do mês.",
          "Cancelar pelo painel também tira o evento do Google Agenda.",
          "Pagamento por Pix: confira no banco e clique em “Pix recebido”. A IA nunca confirma pagamento sozinha.",
        ],
      },
      {
        ancora: "alertas",
        nome: "Alertas",
        href: "/painel/alertas",
        img: "/ajuda/alertas.png",
        serve: "Conversas em que a IA percebeu que uma pessoa da equipe precisa olhar: reclamação, pedido fora do comum, urgência.",
        dicas: ["Depois de cuidar do caso, clique em “Resolvido”.", "O número vermelho no menu mostra quantos alertas estão abertos."],
      },
      {
        ancora: "equipe",
        nome: "Tela da equipe",
        href: "/equipe",
        img: "/ajuda/equipe.png",
        serve: "Uma tela grande com o dia de cada profissional, para deixar aberta num computador ou TV do salão/consultório.",
        dicas: ["Mostra só o primeiro nome do cliente, nunca o telefone.", "Atualiza sozinha."],
      },
    ],
  },
  {
    grupo: "Acompanhar e conta",
    telas: [
      {
        ancora: "relatorio",
        nome: "Relatório do mês",
        href: "/painel/relatorio",
        img: "/ajuda/relatorio.png",
        serve: "Quantos agendamentos, faltas, serviços mais pedidos, horários mais procurados e quanto a IA atendeu no mês.",
        dicas: ["Quanto mais você marca “Concluído” e “Faltou” na Agenda, mais certo fica o relatório."],
      },
      {
        ancora: "empresa",
        nome: "Dados da empresa",
        href: "/painel/empresa",
        serve: "Nome, endereço, o WhatsApp que recebe os avisos de novos agendamentos e a forma de pagamento (Pix) que a IA oferece.",
        dicas: [
          "O WhatsApp de avisos pode ser o celular do dono, diferente do número que a IA usa.",
          "Em “Forma de pagamento” você cadastra a chave Pix. Ela também é usada no sinal das reservas de quarto.",
        ],
      },
      {
        ancora: "usuarios",
        nome: "Usuários",
        href: "/painel/usuarios",
        img: "/ajuda/usuarios.png",
        serve: "Convide pessoas da equipe para entrar no painel com o próprio e-mail e escolha quais telas cada uma abre (só o dono vê esta tela).",
        dicas: [
          "Até 10 pessoas. O convite chega por e-mail para a pessoa criar a senha.",
          "Use os atalhos “Só a agenda”, “Recepção” ou “Tudo”, ou marque as telas uma a uma. Em “Mudar acesso” você troca depois.",
        ],
      },
      {
        ancora: "assinatura",
        nome: "Assinatura",
        href: "/painel/assinatura",
        serve: "Plano (Serviços, Reservas ou Completo), vencimento e pagamento.",
        dicas: [
          "O plano define o que aparece no painel: Serviços (agenda de profissionais), Reservas (quartos e mesas) ou os dois.",
          "Trocou de plano? O valor novo vale a partir da próxima cobrança. Só o dono troca.",
          "Se a assinatura vencer, a IA para de responder, mas nada é apagado.",
        ],
      },
    ],
  },
];

const DUVIDAS = [
  {
    p: "Tenho um restaurante. A IA reserva mesa?",
    r: "Reserva. Cadastre os tamanhos de mesa e os horários de reserva em Mesas. A IA pergunta dia, horário e número de pessoas, coloca o grupo na menor mesa livre que cabe e nunca passa do número de mesas no mesmo horário. Veja a parte “Restaurante: reserva de mesa” desta página.",
  },
  {
    p: "E se um grupo grande quiser reservar?",
    r: "Acima do “Grupo máximo pela IA” (padrão 10 pessoas), a IA não reserva: ela chama a equipe para combinar (juntar mesas, espaço separado). Depois você cadastra a reserva em Reservas de mesa → Nova reserva manual.",
  },
  {
    p: "Tenho uma pousada. O painel serve para mim?",
    r: "Serve. Em vez de serviços com horário, cadastre os tipos de quarto em Quartos, com a quantidade de cada um. A IA reserva por diária e nunca passa do número de quartos da mesma noite. Veja a parte “Pousada: reservas por diária” desta página.",
  },
  {
    p: "Um cliente reservou pelo Booking. A IA pode vender o mesmo quarto?",
    r: "Só se a reserva não estiver no painel. Cadastre-a em Reservas → Nova reserva manual: ela ocupa a vaga e a IA deixa de oferecer aquele quarto naquelas noites.",
  },
  {
    p: "Posso ter vários funcionários e vários serviços?",
    r: "Sim. Cadastre todos os serviços em Serviços e todos os profissionais em Profissionais e horários. Depois, em cada profissional, marque os serviços que ele faz. Um serviço pode ter vários profissionais e um profissional pode fazer vários serviços.",
  },
  {
    p: "Atendo vários clientes ao mesmo tempo (lava-jato, aula em grupo). Como faço?",
    r: "Em Serviços e preços, marque “Aceita mais de um cliente no mesmo horário” e escolha o limite. Ele vale para o serviço inteiro, somando todos os profissionais que o fazem: com limite 5, o sexto cliente recebe outro horário. Um mesmo profissional continua sem fazer dois serviços diferentes ao mesmo tempo; se a sua empresa faz, cadastre uma equipe para cada serviço em Profissionais (ex.: “Equipe lavagem” e “Equipe polimento”).",
  },
  {
    p: "Como faço para um serviço ir só para um funcionário?",
    r: "Em Profissionais e horários, deixe esse serviço marcado apenas no profissional certo e desmarcado nos outros. A IA nunca oferece um profissional que não tem o serviço marcado.",
  },
  {
    p: "O cliente pode escolher com quem quer ser atendido?",
    r: "Pode. Se ele pedir alguém pelo nome, a IA mostra só os horários dessa pessoa. Se não pedir, ela mostra os horários livres de todos que fazem o serviço.",
  },
  {
    p: "Preciso conectar o Google Agenda?",
    r: "Não é obrigatório: a agenda do painel funciona sozinha. Conectar é recomendado porque os agendamentos aparecem no celular de todo mundo e compromissos que você criar no Google bloqueiam o horário para a IA.",
  },
  {
    p: "Cada profissional pode ter a própria agenda no Google?",
    r: "Pode. No Google Agenda, abra Configurações → clique na agenda da pessoa → “Integrar agenda” e copie o “ID da agenda”. Cole esse ID no campo “ID da agenda Google” do profissional. Vazio = usa a agenda padrão da empresa.",
  },
  {
    p: "O WhatsApp desconectou, e agora?",
    r: "Aparece uma faixa vermelha no topo do painel e a IA para de responder. Vá em WhatsApp e Google, clique em Gerar QR Code e leia de novo pelo celular da empresa.",
  },
  {
    p: "Quero responder um cliente eu mesmo. A IA vai atrapalhar?",
    r: "Não. Responda pelo celular (a IA pausa 12 horas naquela conversa) ou clique em “Assumir conversa” na tela Conversas.",
  },
  {
    p: "Mudei um horário ou serviço. Preciso fazer mais alguma coisa?",
    r: "Não, a IA usa as informações novas na hora. Se quiser conferir, faça um teste em Testar a IA.",
  },
];

export function ConteudoAjuda() {
  return (
    <div className="ajuda">
      <div className="cabecalho">
        <h1>Como usar o painel</h1>
        <p className="sutil">
          Um guia rápido de cada tela. Clique em qualquer item do mapa para ir direto para a explicação.
        </p>
      </div>

      <nav className="ajuda-indice" aria-label="Nesta página">
        {VIDEO_TREINAMENTO && <a href="#treinamento">Vídeo de treinamento</a>}
        <a href="#mapa">Mapa do painel</a>
        <a href="#jornada">Como um agendamento acontece</a>
        <a href="#servicos-profissionais">Serviços e profissionais</a>
        <a href="#pousada">Pousada: reservas por diária</a>
        <a href="#restaurante">Restaurante: reserva de mesa</a>
        <a href="#whatsapp">Conectar o WhatsApp</a>
        <a href="#google">Conectar o Google Agenda</a>
        <a href="#telas">Cada tela</a>
        <a href="#duvidas">Dúvidas</a>
      </nav>

      {VIDEO_TREINAMENTO && <Treinamento video={VIDEO_TREINAMENTO} />}

      <section className="cartao" id="mapa">
        <h2>Mapa do painel</h2>
        <p className="sutil">
          O painel tem quatro partes. Faça na ordem: primeiro <strong>configure</strong> e <strong>conecte</strong>; depois é só
          acompanhar o <strong>dia a dia</strong>. Pousadas e restaurantes usam também a quinta parte, de <strong>reservas</strong> (quartos ou mesas).
        </p>
        <MapaMental />
        <MapaLista />
      </section>

      <section className="cartao" id="jornada">
        <h2>Como um agendamento acontece</h2>
        <p className="sutil">Do “oi” do cliente até o lembrete, sem ninguém da equipe precisar mexer.</p>
        <ol className="jornada">
          {JORNADA.map((j, i) => (
            <li key={j.titulo}>
              <span className="jornada-icone" aria-hidden="true">
                {j.icone}
              </span>
              <span className="jornada-num">{i + 1}</span>
              <strong>{j.titulo}</strong>
              <span className="sutil">{j.texto}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="cartao" id="servicos-profissionais">
        <h2>Serviços e profissionais: quem faz o quê</h2>
        <div className="ajuda-dupla">
          <div>
            <p>
              Você pode ter <strong>vários serviços</strong> e <strong>vários profissionais</strong>. A ligação entre eles é feita em{" "}
              <Link href="/painel/profissionais">Profissionais e horários</Link>, marcando em cada pessoa os serviços que ela faz.
            </p>
            <p>No exemplo ao lado:</p>
            <ul className="lista-ajuda">
              <li>
                Cliente pede <strong>Corte</strong> → a IA oferece horários da Ana <em>e</em> do Bruno.
              </li>
              <li>
                Cliente pede <strong>Escova</strong> → só a Ana aparece.
              </li>
              <li>
                Cliente pede <strong>Manicure</strong> → só a Carla aparece.
              </li>
              <li>Se o cliente pedir alguém pelo nome, a IA mostra só os horários dessa pessoa.</li>
            </ul>
            <ol className="passos-numerados">
              <li>
                Cadastre os serviços em <Link href="/painel/servicos">Serviços</Link>.
              </li>
              <li>
                Cadastre as pessoas em <Link href="/painel/profissionais">Profissionais e horários</Link>.
              </li>
              <li>Em cada pessoa, marque os serviços que ela faz e preencha o expediente. Clique em Salvar.</li>
            </ol>
          </div>
          <DiagramaServicos />
        </div>
      </section>

      <section className="cartao" id="pousada">
        <h2>Pousada: reservas por diária</h2>
        <p className="sutil">
          Para hospedagem a IA não marca horário: ela reserva <strong>noites</strong> num tipo de quarto. As telas{" "}
          <Link href="/painel/quartos">Quartos</Link> e <Link href="/painel/reservas">Reservas de quarto</Link> ficam no grupo “Reservas” do menu
          lateral.
        </p>
        <div className="ajuda-dupla">
          <div>
            <p>
              Você cadastra o <strong>tipo</strong> de quarto e quantos tem dele. No exemplo ao lado são 3 quartos casal:
            </p>
            <ul className="lista-ajuda">
              <li>
                Sábado já tem 3 reservas (<strong>3/3</strong>): a IA diz que está lotado e oferece outro tipo de quarto ou outra data.
              </li>
              <li>Sexta e domingo ainda têm vaga, então a IA continua reservando.</li>
              <li>
                Quem entra na sexta e sai no domingo paga <strong>2 noites</strong>. O domingo fica livre para o próximo hóspede.
              </li>
              <li>A trava vale para tudo: reservas da IA e reservas feitas por você no painel.</li>
            </ul>
            <ol className="passos-numerados">
              <li>
                Em <Link href="/painel/quartos">Quartos</Link>, cadastre cada tipo com quantidade, máximo de hóspedes e diária.
              </li>
              <li>Embaixo, confira check-in, check-out, mínimo de noites e se quer cobrar sinal.</li>
              <li>
                Faça uma reserva de teste em <Link href="/painel/simulador">Testar a IA</Link> (no teste nada é gravado).
              </li>
            </ol>
          </div>
          <DiagramaOcupacao />
        </div>

        <h3 className="subtitulo-ajuda">Como uma reserva acontece</h3>
        <ol className="jornada">
          {RESERVA.map((j, i) => (
            <li key={j.titulo}>
              <span className="jornada-icone" aria-hidden="true">
                {j.icone}
              </span>
              <span className="jornada-num">{i + 1}</span>
              <strong>{j.titulo}</strong>
              <span className="sutil">{j.texto}</span>
            </li>
          ))}
        </ol>

        <h3 className="subtitulo-ajuda">Sinal para garantir a reserva (opcional)</h3>
        <p>
          Em <Link href="/painel/quartos">Quartos → Regras da hospedagem</Link>, coloque a porcentagem do sinal (ex.: 30%) e o prazo para
          pagar (ex.: 24 horas). É preciso ter a chave Pix cadastrada no <Link href="/painel/empresa#bloco-pagamento">Dados da empresa</Link>.
        </p>
        <ul className="lista-ajuda">
          <li>
            A IA manda a chave Pix com o valor do sinal e o prazo. A reserva fica <strong>aguardando sinal</strong> e já segura o quarto.
          </li>
          <li>
            Você confere o Pix no app do banco e clica em <strong>Sinal recebido</strong> em{" "}
            <Link href="/painel/reservas">Reservas</Link>. A IA nunca confirma pagamento sozinha.
          </li>
          <li>Se ninguém marcar até o prazo, a reserva é cancelada, o quarto volta a ficar livre e você recebe um aviso.</li>
          <li>Sinal 0% = sem sinal: a reserva já sai confirmada.</li>
        </ul>
      </section>

      <section className="cartao" id="restaurante">
        <h2>Restaurante: reserva de mesa</h2>
        <p className="sutil">
          Para restaurante a IA reserva <strong>mesa num horário</strong>. As telas <Link href="/painel/mesas">Mesas</Link> e{" "}
          <Link href="/painel/reservas-mesa">Reservas de mesa</Link> ficam no grupo “Reservas” do menu lateral.
        </p>
        <div className="ajuda-dupla">
          <div>
            <ul className="lista-ajuda">
              <li>
                Você cadastra o <strong>tamanho</strong> da mesa e quantas tem: “Mesa para 2” × 3, “Mesa para 4” × 2. A IA põe o grupo na
                <strong> menor mesa livre que cabe</strong>. No exemplo ao lado as mesas de 2 estão lotadas às 20h, então o casal vai para a de 4.
              </li>
              <li>
                Cada reserva <strong>segura a mesa</strong> pelo tempo de mesa (padrão 2 horas). Uma mesa reservada às 19h volta a ficar
                livre às 21h.
              </li>
              <li>
                Os horários vão de 30 em 30 minutos (ou 15 / 60) dentro das faixas que você colocou para cada dia. Feriado fechado: use “Dias
                em que o restaurante fecha” na tela Mesas.
              </li>
              <li>
                Não tem sinal: a IA avisa a <strong>tolerância de atraso</strong> (padrão 15 minutos) e manda lembrete antes do horário.
              </li>
              <li>Grupo acima do limite (padrão 10 pessoas) vai para a equipe pelo alerta; a IA não reserva sozinha.</li>
            </ul>
          </div>
          <DiagramaMesas />
        </div>
        <h3 className="subtitulo-ajuda">Como uma reserva de mesa acontece</h3>
        <ol className="jornada">
          {RESERVA_MESA.map((j, i) => (
            <li key={j.titulo}>
              <span className="jornada-icone" aria-hidden="true">
                {j.icone}
              </span>
              <span className="jornada-num">{i + 1}</span>
              <strong>{j.titulo}</strong>
              <span className="sutil">{j.texto}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="cartao" id="whatsapp">
        <h2>Conectar o WhatsApp</h2>
        <p className="sutil">Use um número só da empresa (de preferência WhatsApp Business). Leva menos de 1 minuto.</p>
        <ol className="cartoes-passo">
          <li>
            <Mock>
              <div className="mock-botao">Conectar WhatsApp</div>
            </Mock>
            <strong>1. Gere o QR Code</strong>
            <span className="sutil">
              Em <Link href="/painel/conexoes">WhatsApp e Google</Link>, clique em <em>Conectar WhatsApp</em>.
            </span>
          </li>
          <li>
            <Mock celular>
              <div className="mock-linha">⋮ Mais opções</div>
              <div className="mock-linha forte">Aparelhos conectados</div>
              <div className="mock-botao verde">Conectar aparelho</div>
            </Mock>
            <strong>2. Abra o WhatsApp no celular</strong>
            <span className="sutil">
              Menu (⋮ ou Configurações) → <em>Aparelhos conectados</em> → <em>Conectar aparelho</em>.
            </span>
          </li>
          <li>
            <Mock>
              <div className="mock-qr" aria-hidden="true" />
            </Mock>
            <strong>3. Leia o código</strong>
            <span className="sutil">Aponte a câmera para o QR Code da tela. Em segundos aparece “conectado”.</span>
          </li>
        </ol>
      </section>

      <section className="cartao" id="google">
        <h2>Conectar o Google Agenda</h2>
        <p className="sutil">
          Opcional, mas recomendado. O Google mostra algumas telas de segurança: é normal. Siga os passos abaixo.
        </p>
        <ol className="cartoes-passo">
          <li>
            <Mock>
              <div className="mock-botao">Conectar Google Agenda</div>
            </Mock>
            <strong>1. Clique em conectar</strong>
            <span className="sutil">
              Em <Link href="/painel/conexoes">WhatsApp e Google</Link>, clique em <em>Conectar Google Agenda</em>.
            </span>
          </li>
          <li>
            <Mock google>
              <div className="mock-titulo">Escolha uma conta</div>
              <div className="mock-conta">
                <span className="mock-avatar">E</span> empresa@gmail.com
              </div>
              <div className="mock-conta apagada">Usar outra conta</div>
            </Mock>
            <strong>2. Escolha a conta</strong>
            <span className="sutil">Use a conta Google da agenda que a empresa usa.</span>
          </li>
          <li>
            <Mock google>
              <div className="mock-titulo">⚠️ O Google não verificou este app</div>
              <div className="mock-link destaque-mock">Avançado</div>
              <div className="mock-link">Acessar Iris Atende (não seguro)</div>
            </Mock>
            <strong>3. Aviso de app não verificado</strong>
            <span className="sutil">
              Clique em <em>Avançado</em> e depois em <em>Acessar Iris Atende</em>. O aviso aparece porque o Iris Atende ainda não passou pela
              verificação do Google. O acesso é só à agenda.
            </span>
          </li>
          <li>
            <Mock google>
              <div className="mock-titulo">Iris Atende quer acessar sua Conta do Google</div>
              <div className="mock-check">
                <span className="caixa marcada">✓</span> Ver e editar eventos em todas as agendas
              </div>
              <div className="mock-check">
                <span className="caixa marcada">✓</span> Ver a lista das suas agendas
              </div>
              <div className="mock-botao azul">Continuar</div>
            </Mock>
            <strong>4. Marque TODAS as permissões</strong>
            <span className="sutil">
              Esta é a parte mais importante: <strong>marque as caixinhas</strong> (ou “Selecionar tudo”) antes de clicar em{" "}
              <em>Continuar</em>. Sem elas, a IA não consegue ver nem criar eventos.
            </span>
          </li>
          <li>
            <Mock>
              <div className="mock-linha">
                <span className="mock-selo">conectado</span> empresa@gmail.com
              </div>
              <div className="mock-linha">Agenda padrão: Principal ▾</div>
            </Mock>
            <strong>5. Escolha a agenda padrão</strong>
            <span className="sutil">De volta ao painel, escolha em qual agenda os agendamentos devem aparecer e clique em Salvar.</span>
          </li>
        </ol>
        <div className="aviso" style={{ marginTop: 16, marginBottom: 0 }}>
          <strong>Deu errado?</strong> Se aparecer “O Google não liberou o acesso contínuo” ou a agenda não sincronizar, entre em{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
            myaccount.google.com/permissions
          </a>
          , remova o Iris Atende e conecte de novo, marcando todas as caixinhas.
        </div>
      </section>

      <section id="telas">
        <h2 className="titulo-secao">Cada tela, uma por uma</h2>
        {TELAS.map((g) => (
          <div key={g.grupo}>
            <h3 className="grupo-telas">{g.grupo}</h3>
            <div className="telas-ajuda">
              {g.telas.map((t) => (
                <article className="cartao tela-ajuda" id={t.ancora} key={t.ancora}>
                  {t.img && (
                    <a href={t.img} target="_blank" rel="noreferrer" className="tela-print">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.img} alt={`Print da tela ${t.nome}`} loading="lazy" />
                    </a>
                  )}
                  <div className="tela-texto">
                    <h2>{t.nome}</h2>
                    <p>{t.serve}</p>
                    <ul className="lista-ajuda">
                      {t.dicas.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                    <Link href={t.href} className="botao secundario" target={t.href === "/equipe" ? "_blank" : undefined}>
                      Abrir {t.nome} →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="cartao" id="duvidas">
        <h2>Dúvidas frequentes</h2>
        <div className="duvidas">
          {DUVIDAS.map((d) => (
            <details key={d.p}>
              <summary>{d.p}</summary>
              <p>{d.r}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="cartao ajuda-contato">
        <h2>Ainda com dúvida?</h2>
        <p>
          Escreva para <a href={`mailto:${EMAIL_SUPORTE}`}>{EMAIL_SUPORTE}</a>. Se for um erro, conte o que estava fazendo e, se puder, mande
          um print da tela.
        </p>
      </section>
    </div>
  );
}

/** Desenho simples de uma tela (computador, celular ou Google) para ilustrar um passo. */
function Mock({ children, celular, google }: { children: React.ReactNode; celular?: boolean; google?: boolean }) {
  return (
    <div className={`mock${celular ? " celular" : ""}${google ? " google" : ""}`} aria-hidden="true">
      {google && <div className="mock-g">Google</div>}
      {children}
    </div>
  );
}
