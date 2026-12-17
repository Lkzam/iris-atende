import { z } from "zod";

// Blocos de configuração (config_ia) que a empresa edita no painel e o que cada um deixa mudar.
// Tudo que é editável aqui são colunas de config_ia que o painel pode alterar (grant da migração 0004).

export type Campo =
  | { tipo: "liga"; nome: string; rotulo: string; ajuda?: string }
  | { tipo: "numero"; nome: string; rotulo: string; min: number; max: number; ajuda?: string }
  | { tipo: "opcoes"; nome: string; rotulo: string; opcoes: number[]; sufixo: string }
  | { tipo: "texto"; nome: string; rotulo: string; max: number; placeholder?: string; alto?: boolean }
  | { tipo: "curto"; nome: string; rotulo: string; max: number; opcional?: boolean; placeholder?: string; ajuda?: string };

export interface Passo {
  titulo: string;
  descricao: string;
  campos: Campo[];
  /** Regras de segurança desse passo que a empresa não muda. */
  fixas?: string[];
  links?: { href: string; texto: string }[];
}

export const PASSOS = {
  entrada: {
    titulo: "Cliente manda mensagem",
    descricao:
      "Tudo começa quando alguém escreve para o WhatsApp da empresa. A IA espera alguns segundos para juntar mensagens seguidas e responde tudo de uma vez.",
    campos: [{ tipo: "liga", nome: "ia_ativa", rotulo: "A IA responde os clientes", ajuda: "Desligada, as mensagens chegam em Conversas para a equipe responder." }],
    fixas: [
      "Se alguém da equipe responder pelo celular, a IA para naquela conversa.",
      "Áudio, foto e figurinha: a IA pede para o cliente escrever.",
      "No máximo 30 respostas da IA por conversa a cada hora; passou disso, vai para a equipe.",
    ],
    links: [
      { href: "/painel/conexoes", texto: "Conectar o WhatsApp" },
      { href: "/painel/simulador", texto: "Testar a IA" },
    ],
  },
  boas_vindas: {
    titulo: "Boas-vindas",
    descricao: "A primeira resposta da conversa. A IA se apresenta com o nome que você escolher e cumprimenta do seu jeito.",
    campos: [
      { tipo: "curto", nome: "nome_assistente", rotulo: "Nome da assistente", max: 40 },
      { tipo: "texto", nome: "boas_vindas", rotulo: "Mensagem de boas-vindas", max: 600, placeholder: "Ex.: Oi! Aqui é a Iris do Salão Bella 💜" },
    ],
    fixas: ["Na primeira resposta vai junto o aviso de que é um atendimento automático (LGPD)."],
  },
  servicos: {
    titulo: "Serviços e preços",
    descricao: "A IA só fala de serviços, preços e durações que estão cadastrados. Para mudar, edite a lista de serviços.",
    campos: [],
    fixas: ["A IA nunca inventa preço nem serviço: se não estiver cadastrado, ela chama a equipe."],
    links: [{ href: "/painel/servicos", texto: "Editar serviços e preços" }],
  },
  horarios: {
    titulo: "Horários livres",
    descricao: "A IA consulta a agenda de verdade (expediente, folgas, agendamentos e Google Agenda) e oferece até 4 opções.",
    campos: [
      { tipo: "opcoes", nome: "intervalo_slots_min", rotulo: "Horários de quanto em quanto", opcoes: [10, 15, 20, 30, 60], sufixo: "min" },
      { tipo: "numero", nome: "antecedencia_min_horas", rotulo: "Antecedência mínima (horas)", min: 0, max: 168, ajuda: "Com 2, às 14h a IA só oferece a partir das 16h." },
      { tipo: "numero", nome: "janela_dias", rotulo: "Agenda aberta até (dias à frente)", min: 1, max: 180 },
    ],
    links: [{ href: "/painel/profissionais", texto: "Expediente, folgas e feriados" }],
  },
  nome: {
    titulo: "Pedir o nome",
    descricao: "Antes de agendar, a IA pergunta o nome do cliente (se ainda não souber). O nome aparece na agenda e no seu aviso.",
    campos: [{ tipo: "liga", nome: "pedir_nome", rotulo: "Pedir o nome antes de agendar" }],
  },
  pagamento: {
    titulo: "Forma de pagamento",
    descricao:
      "Opcional. Antes de agendar, a IA pergunta se o cliente quer pagar por Pix agora, pela conversa, ou presencialmente. Se escolher Pix, ela manda a sua chave.",
    campos: [
      { tipo: "liga", nome: "pagamento_perguntar", rotulo: "Perguntar como o cliente quer pagar" },
      {
        tipo: "curto",
        nome: "pagamento_pix_chave",
        rotulo: "Chave Pix (opcional)",
        max: 140,
        opcional: true,
        placeholder: "CNPJ, e-mail, telefone ou chave aleatória",
        ajuda: "Sem chave, a IA avisa que o pagamento é presencial.",
      },
      { tipo: "curto", nome: "pagamento_pix_titular", rotulo: "Nome do titular da conta", max: 100, opcional: true },
      {
        tipo: "texto",
        nome: "pagamento_instrucoes",
        rotulo: "Instruções depois do Pix",
        max: 600,
        placeholder: "Ex.: Envie o comprovante aqui. O horário fica garantido após a confirmação.",
      },
    ],
    fixas: [
      "A IA nunca diz que o pagamento foi recebido: quem confere o comprovante é a equipe.",
      "Problema com cobrança ou reembolso vai para a equipe e vira alerta no painel.",
    ],
  },
  confirmar: {
    titulo: "Confirmar o resumo",
    descricao: "A IA repete serviço, profissional, dia e hora e só agenda depois que o cliente disser que sim.",
    campos: [],
    fixas: ["Sempre pede a confirmação do cliente antes de agendar, remarcar ou cancelar."],
  },
  agendado: {
    titulo: "Agendado",
    descricao: "O horário é reservado na hora, sem risco de dois clientes no mesmo horário, e aparece na Agenda (e no Google Agenda, se conectado).",
    campos: [],
    fixas: ["Se outra pessoa pegou o horário um segundo antes, a IA avisa e oferece outras opções."],
    links: [
      { href: "/painel/agenda", texto: "Ver a agenda" },
      { href: "/painel/conexoes", texto: "Conectar o Google Agenda" },
    ],
  },
  lembrete: {
    titulo: "Lembrete do horário",
    descricao:
      "Antes do horário, o sistema manda uma mensagem no WhatsApp do cliente lembrando o serviço, o profissional, o dia e a hora, e pede para confirmar. Se ele responder, a IA confirma a presença, remarca ou cancela.",
    campos: [
      { tipo: "liga", nome: "lembrete_ativo", rotulo: "Mandar lembrete antes do horário" },
      { tipo: "opcoes", nome: "lembrete_horas", rotulo: "Quanto tempo antes", opcoes: [2, 12, 24, 48], sufixo: "h" },
    ],
    fixas: [
      "Só manda das 7h às 21h. Quem agendou há pouco tempo não recebe lembrete logo em seguida.",
      "Se o cliente remarcar, ele recebe o lembrete do horário novo.",
      "Na Agenda aparece quem já recebeu o lembrete e quem confirmou.",
    ],
    links: [{ href: "/painel/agenda", texto: "Ver a agenda" }],
  },
  ja_tem: {
    titulo: "Acha o horário do cliente",
    descricao: "Quando o cliente quer mudar algo, a IA procura os agendamentos feitos por aquele número de WhatsApp.",
    campos: [],
    fixas: ["A IA só mexe nos horários do próprio número que está conversando."],
  },
  remarcar: {
    titulo: "Remarcar",
    descricao: "O cliente pede outro dia ou horário. Desligado, a conversa vai para a equipe resolver.",
    campos: [{ tipo: "liga", nome: "ia_pode_remarcar", rotulo: "A IA pode remarcar" }],
  },
  cancelar: {
    titulo: "Cancelar",
    descricao: "O cliente desiste do horário. Desligado, a conversa vai para a equipe resolver.",
    campos: [{ tipo: "liga", nome: "ia_pode_cancelar", rotulo: "A IA pode cancelar" }],
  },
  prazo: {
    titulo: "Prazo para mudar",
    descricao: "Até quantas horas antes do horário a IA ainda remarca ou cancela. Depois disso, a conversa vai para a equipe.",
    campos: [
      {
        tipo: "numero",
        nome: "antecedencia_alteracao_horas",
        rotulo: "Até quantas horas antes",
        min: 0,
        max: 168,
        ajuda: "0 = a qualquer momento. Com 24, quem pedir no mesmo dia fala com uma pessoa.",
      },
    ],
  },
  duvidas: {
    titulo: "Dúvidas e informações",
    descricao: "O que a IA sabe responder além de serviços e horários: estacionamento, pagamento, endereço etc.",
    campos: [
      {
        tipo: "texto",
        nome: "faq",
        rotulo: "Perguntas frequentes e informações",
        max: 6000,
        alto: true,
        placeholder: "Estacionamento: tem na rua.\nFormas de pagamento: Pix e cartão.",
      },
    ],
    fixas: ["Assuntos que não são do atendimento: a IA diz com gentileza que só ajuda com a empresa."],
  },
  tom: {
    titulo: "Jeito de falar",
    descricao: "Como a IA escreve: mais formal, mais descontraída, com ou sem emoji.",
    campos: [{ tipo: "texto", nome: "tom", rotulo: "Tom de voz", max: 600, placeholder: "Ex.: simpática, informal, usa emojis com moderação" }],
    fixas: ["Mensagens curtas, sem tabelas, no máximo um emoji por mensagem."],
  },
  regras: {
    titulo: "Regras da empresa",
    descricao: "Combinados que a IA deve seguir, como restrições de dia ou de serviço.",
    campos: [{ tipo: "texto", nome: "regras", rotulo: "Regras da empresa", max: 3000, placeholder: "Ex.: não agendar coloração aos sábados." }],
    fixas: ["Se uma regra daqui contradisser as regras de segurança, valem as de segurança."],
  },
  equipe: {
    titulo: "Chamar a equipe",
    descricao: "A IA passa a conversa para uma pessoa e para de responder nela até a equipe devolver.",
    campos: [],
    fixas: [
      "Quando o cliente pede uma pessoa, reclama ou tem problema com pagamento/reembolso.",
      "Quando a IA não tem certeza ou a informação não está cadastrada.",
      "Nunca pede CPF, cartão, senha ou dados de saúde.",
    ],
    links: [{ href: "/painel/conversas", texto: "Ver as conversas" }],
  },
  aviso: {
    titulo: "Você recebe o aviso",
    descricao: "A cada agendamento, remarcação, cancelamento ou pedido de atendente, o sistema manda um aviso no WhatsApp da empresa.",
    campos: [],
    fixas: ["Se o aviso falhar, o sistema tenta de novo sozinho e mostra no Início."],
    links: [{ href: "/painel/empresa", texto: "Mudar o número que recebe os avisos" }],
  },
} satisfies Record<string, Passo>;

export type IdPasso = keyof typeof PASSOS;

export function ehPasso(id: unknown): id is IdPasso {
  return typeof id === "string" && Object.hasOwn(PASSOS, id);
}

/** Lê do formulário só os campos do passo, validando cada um. Checkbox ausente = desligado. */
export function lerCampos(passo: Passo, form: FormData): Record<string, string | number | boolean> {
  const dados: Record<string, string | number | boolean> = {};
  for (const c of passo.campos) {
    const bruto = form.get(c.nome);
    switch (c.tipo) {
      case "liga":
        dados[c.nome] = bruto === "on";
        break;
      case "numero":
        dados[c.nome] = z.coerce.number().int().min(c.min).max(c.max).parse(bruto);
        break;
      case "opcoes":
        dados[c.nome] = z.coerce.number().refine((n) => c.opcoes.includes(n)).parse(bruto);
        break;
      case "curto":
        dados[c.nome] = c.opcional ? z.string().trim().max(c.max).parse(bruto ?? "") : z.string().trim().min(1).max(c.max).parse(bruto);
        break;
      case "texto":
        dados[c.nome] = z.string().trim().max(c.max).parse(bruto ?? "");
        break;
    }
  }
  return dados;
}
