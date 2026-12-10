import { DateTime } from "luxon";

// WhatsApp da empresa caiu: regras puras (testadas). O envio do e-mail fica em queda-aviso.ts.

/** Espera antes de avisar: a Evolution reconecta sozinha em quedas curtas (rede, reinício). */
export const ESPERA_PARA_AVISAR_MS = 5 * 60_000;

export type EstadoConexao = "conectado" | "conectando" | "desconectado";

export interface CanalConexao {
  status: string;
  desconectado_em: string | null;
  queda_avisada_em: string | null;
}

/**
 * O que gravar no canal quando chega um estado novo da Evolution.
 * Voltou a conectar: limpa a queda (o próximo cair avisa de novo). Caiu estando conectado: marca a hora.
 */
export function mudancaDeConexao(
  anterior: CanalConexao,
  estado: EstadoConexao,
  agora: Date,
): { status: EstadoConexao; desconectado_em?: string | null; queda_avisada_em?: string | null } {
  if (estado === "conectado") return { status: estado, desconectado_em: null, queda_avisada_em: null };
  if (anterior.status === "conectado" && !anterior.desconectado_em) {
    return { status: estado, desconectado_em: agora.toISOString() };
  }
  return { status: estado };
}

/** Já passou o tempo de espera e ninguém foi avisado desta queda? */
export function deveAvisarQueda(c: CanalConexao, agora: Date): boolean {
  if (c.status === "conectado" || !c.desconectado_em || c.queda_avisada_em) return false;
  return agora.getTime() - new Date(c.desconectado_em).getTime() >= ESPERA_PARA_AVISAR_MS;
}

export function emailDeQueda(d: { empresa: string; desde: Date; fuso: string; appUrl: string }): { assunto: string; texto: string } {
  const quando = DateTime.fromJSDate(d.desde, { zone: d.fuso }).setLocale("pt-BR").toFormat("dd/MM 'às' HH:mm");
  return {
    assunto: `⚠️ O WhatsApp da ${d.empresa} desconectou`,
    texto: [
      "Olá!",
      "",
      `O WhatsApp da ${d.empresa} desconectou do Iris Atende em ${quando}.`,
      "Enquanto ele estiver desconectado, a IA NÃO responde os seus clientes e os lembretes não são enviados.",
      "",
      "Para voltar:",
      `1. Abra ${d.appUrl}/painel/conexoes`,
      "2. Clique em \"Gerar QR Code\".",
      "3. No celular da empresa: WhatsApp > Aparelhos conectados > Conectar um aparelho, e leia o QR Code.",
      "",
      "Se o celular ficou sem internet ou sem bateria, ligue e conecte de novo. Mensagens que chegarem nesse meio-tempo",
      "aparecem no painel, em Conversas.",
      "",
      "Iris Atende (mensagem automática)",
    ].join("\n"),
  };
}
