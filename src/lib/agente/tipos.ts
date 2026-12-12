import type { UsoChamada } from "./custos";
import type { RegrasHospedagem } from "@/lib/reservas/regras";
import type { RegrasMesa } from "@/lib/mesas/regras";
// Tipos compartilhados entre o agente (Pessoa B) e o canal/integrações (Pessoa A).
// Mudanças aqui afetam os dois lados: combinar antes.

export interface ConfigIa {
  nomeAssistente: string;
  tom: string;
  boasVindas: string;
  faq: string;
  regras: string;
  antecedenciaMinHoras: number;
  janelaDias: number;
  intervaloSlotsMin: number;
  iaAtiva: boolean;
  // Fluxo (editável no painel e aplicado no código)
  iaPodeRemarcar: boolean;
  iaPodeCancelar: boolean;
  antecedenciaAlteracaoHoras: number; // remarcar/cancelar pela IA só até X horas antes
  pedirNome: boolean;
  // Pagamento (opcional por empresa)
  pagamentoPerguntar: boolean; // a IA pergunta se o cliente paga por Pix na conversa ou presencialmente
  pagamentoPixChave: string; // vazio = não oferece Pix pela conversa
  pagamentoPixTitular: string;
  pagamentoInstrucoes: string;
}

export interface ContextoConversa {
  empresaId: string;
  empresaNome: string;
  nicho: "salao" | "clinica_odontologica" | "pousada" | "restaurante" | "outro";
  fuso: string;
  endereco: string | null;
  conversaId: string;
  clienteId: string;
  clienteNome: string | null;
  clienteTelefone: string;
  config: ConfigIa;
  simulacao: boolean; // simulador do painel: nada é gravado de verdade
  /** Reservas por diária (pousada). Vazio = a empresa não tem quartos cadastrados: a IA não oferece reservas. */
  hospedagem?: RegrasHospedagem | null;
  /** Reservas de mesa (restaurante). Vazio = a empresa não tem mesas cadastradas: a IA não oferece reserva de mesa. */
  mesas?: RegrasMesa | null;
  /** Minutos desde a 1ª mensagem ainda sem resposta (IA estava fora do ar). Acima de 5, a IA pede desculpas. */
  atrasoMinutos?: number;
}

export type FormaPagamento = "pix" | "presencial";

export interface ServicoInfo {
  id: string;
  nome: string;
  descricao: string | null;
  duracao_min: number;
  preco: string; // já formatado: "R$ 50,00", "a partir de R$ 80,00", "sob orçamento"
  profissionais: { id: string; nome: string }[];
}

/** Resultado de uma ferramenta: vai como JSON para o modelo. */
export type ResultadoFerramenta = Record<string, unknown> & { ok: boolean };

/** O que o agente pode fazer. A empresa, a conversa e o cliente vêm do contexto do servidor, nunca do modelo. */
export interface Operacoes {
  listarServicos(): Promise<ResultadoFerramenta>;
  consultarDisponibilidade(e: { servico_id: string; profissional_id?: string | null; data: string; dias?: number | null; a_partir_das?: string | null }): Promise<ResultadoFerramenta>;
  agendar(e: {
    servico_id: string;
    profissional_id?: string | null;
    inicio: string;
    nome_cliente?: string | null;
    forma_pagamento?: FormaPagamento | null;
  }): Promise<ResultadoFerramenta>;
  meusAgendamentos(): Promise<ResultadoFerramenta>;
  remarcar(e: { agendamento_id: string; novo_inicio: string; profissional_id?: string | null }): Promise<ResultadoFerramenta>;
  cancelar(e: { agendamento_id: string }): Promise<ResultadoFerramenta>;
  confirmarPresenca(e: { agendamento_id: string }): Promise<ResultadoFerramenta>;
  chamarAtendente(e: { motivo: string }): Promise<ResultadoFerramenta>;
  // Reservas por diária (só quando a empresa tem quartos)
  listarQuartos?(): Promise<ResultadoFerramenta>;
  consultarQuartos?(e: { entrada: string; saida: string; hospedes: number }): Promise<ResultadoFerramenta>;
  reservarQuarto?(e: {
    quarto_id: string;
    entrada: string;
    saida: string;
    hospedes: number;
    nome_cliente?: string | null;
    forma_pagamento?: FormaPagamento | null;
  }): Promise<ResultadoFerramenta>;
  minhasReservas?(): Promise<ResultadoFerramenta>;
  remarcarReserva?(e: { reserva_id: string; entrada: string; saida: string; quarto_id?: string | null; hospedes?: number | null }): Promise<ResultadoFerramenta>;
  cancelarReserva?(e: { reserva_id: string }): Promise<ResultadoFerramenta>;
  // Reservas de mesa (só quando a empresa tem mesas)
  consultarMesas?(e: { data: string; pessoas: number; a_partir_das?: string | null }): Promise<ResultadoFerramenta>;
  reservarMesa?(e: { inicio: string; pessoas: number; nome_cliente?: string | null; observacao?: string | null }): Promise<ResultadoFerramenta>;
  minhasReservasMesa?(): Promise<ResultadoFerramenta>;
  remarcarReservaMesa?(e: { reserva_id: string; novo_inicio: string; pessoas?: number | null }): Promise<ResultadoFerramenta>;
  cancelarReservaMesa?(e: { reserva_id: string }): Promise<ResultadoFerramenta>;
}

export interface MensagemHistorico {
  autor: "cliente" | "ia" | "humano" | "sistema" | "lembrete";
  texto: string;
}

export interface RespostaAgente {
  texto: string;
  ferramentasUsadas: string[];
  passouParaHumano: boolean;
  /** Tokens gastos em cada chamada ao modelo desta resposta (para o controle de custo por empresa). */
  uso: UsoChamada[];
}
