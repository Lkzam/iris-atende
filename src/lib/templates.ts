// Templates por nicho: o onboarding vira "preencher o template".

export interface ServicoModelo {
  nome: string;
  duracao_min: number;
  tipo_preco: "fixo" | "a_partir_de" | "sob_orcamento";
  preco_centavos: number | null;
  descricao?: string;
}

export interface Template {
  servicos: ServicoModelo[];
  tom: string;
  boasVindas: string;
  faq: string;
  regras: string;
  expediente: { dias: number[]; inicio: string; fim: string };
  /** Hospedagem: tipos de quarto de exemplo (o dono ajusta em Quartos). */
  quartos?: { nome: string; descricao: string; quantidade: number; hospedes_max: number; diaria_centavos: number }[];
  /** Restaurante: mesas de exemplo e horários de reserva (o dono ajusta em Mesas). */
  mesas?: { nome: string; lugares: number; quantidade: number }[];
  horariosMesa?: { dias: number[]; faixas: { inicio: string; fim: string }[] };
}

export type Nicho = "salao" | "clinica_odontologica" | "pousada" | "restaurante" | "outro";

export const TEMPLATES: Record<Nicho, Template> = {
  salao: {
    servicos: [
      { nome: "Corte feminino", duracao_min: 60, tipo_preco: "a_partir_de", preco_centavos: 8000 },
      { nome: "Corte masculino", duracao_min: 30, tipo_preco: "fixo", preco_centavos: 4500 },
      { nome: "Escova", duracao_min: 45, tipo_preco: "a_partir_de", preco_centavos: 6000 },
      { nome: "Coloração", duracao_min: 120, tipo_preco: "sob_orcamento", preco_centavos: null, descricao: "Valor depende do comprimento e da técnica." },
      { nome: "Manicure", duracao_min: 45, tipo_preco: "fixo", preco_centavos: 3500 },
      { nome: "Pedicure", duracao_min: 45, tipo_preco: "fixo", preco_centavos: 4000 },
    ],
    tom: "Simpático, acolhedor e animado, como uma recepcionista de salão. Frases curtas.",
    boasVindas: "Oi! Que bom falar com você 💇‍♀️ Posso te ajudar a ver horários, preços ou já marcar seu atendimento.",
    faq: "Formas de pagamento: Pix, débito e crédito.\nTolerância de atraso: 15 minutos.",
    regras: "Para coloração, avise que o valor final é confirmado no salão após avaliação.",
    expediente: { dias: [2, 3, 4, 5, 6], inicio: "09:00", fim: "19:00" },
  },
  clinica_odontologica: {
    servicos: [
      { nome: "Avaliação", duracao_min: 30, tipo_preco: "fixo", preco_centavos: 0 },
      { nome: "Limpeza (profilaxia)", duracao_min: 45, tipo_preco: "a_partir_de", preco_centavos: 15000 },
      { nome: "Clareamento", duracao_min: 60, tipo_preco: "sob_orcamento", preco_centavos: null },
    ],
    tom: "Cordial, calmo e profissional. Nada de diagnóstico: só agendamento e informações gerais.",
    boasVindas: "Olá! Sou a assistente virtual da clínica. Posso te ajudar a agendar uma consulta.",
    faq: "Atendemos convênios? Confirme com a equipe (chame um atendente).",
    regras: "Em caso de dor forte, sangramento ou urgência, chame um atendente imediatamente.",
    expediente: { dias: [1, 2, 3, 4, 5], inicio: "08:00", fim: "18:00" },
  },
  pousada: {
    servicos: [],
    quartos: [
      { nome: "Quarto casal", descricao: "Cama de casal, banheiro privativo e ar-condicionado.", quantidade: 4, hospedes_max: 2, diaria_centavos: 25000 },
      { nome: "Quarto família", descricao: "Cama de casal e duas de solteiro, banheiro privativo.", quantidade: 2, hospedes_max: 4, diaria_centavos: 38000 },
    ],
    tom: "Acolhedor e prestativo, como a recepção de uma pousada. Frases curtas.",
    boasVindas: "Olá! Seja bem-vindo(a) 🏡 Posso te ajudar a ver quartos disponíveis, valores e fazer sua reserva.",
    faq: "Café da manhã: incluso na diária.\nEstacionamento: gratuito no local.\nPets: consulte a equipe.",
    regras: "Se o cliente pedir algo especial (berço, cama extra, chegada fora do horário), anote e chame um atendente para confirmar.",
    expediente: { dias: [], inicio: "08:00", fim: "20:00" },
  },
  restaurante: {
    servicos: [],
    mesas: [
      { nome: "Mesa para 2", lugares: 2, quantidade: 6 },
      { nome: "Mesa para 4", lugares: 4, quantidade: 4 },
      { nome: "Mesa para 6", lugares: 6, quantidade: 2 },
    ],
    horariosMesa: {
      dias: [2, 3, 4, 5, 6, 7],
      faixas: [
        { inicio: "12:00", fim: "14:30" },
        { inicio: "19:00", fim: "22:00" },
      ],
    },
    tom: "Simpático e ágil, como a recepção de um restaurante. Frases curtas.",
    boasVindas: "Olá! 🍽️ Posso te ajudar a reservar uma mesa, ver o horário de funcionamento ou tirar dúvidas.",
    faq: "Formas de pagamento: Pix, débito e crédito.\nCardápio: peça à equipe ou veja no nosso Instagram.",
    regras: "Pedidos especiais (bolo de aniversário, decoração, cardápio fechado para grupo) devem ser confirmados pela equipe: chame um atendente.",
    expediente: { dias: [], inicio: "12:00", fim: "23:00" },
  },
  outro: {
    servicos: [{ nome: "Atendimento", duracao_min: 60, tipo_preco: "sob_orcamento", preco_centavos: null }],
    tom: "Cordial e objetivo.",
    boasVindas: "Olá! Posso te ajudar com informações e agendamentos.",
    faq: "",
    regras: "",
    expediente: { dias: [1, 2, 3, 4, 5], inicio: "09:00", fim: "18:00" },
  },
};
