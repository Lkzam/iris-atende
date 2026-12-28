/**
 * Vídeo de treinamento da tela de Ajuda, hospedado no YouTube como "não listado".
 * Cole aqui só o código do vídeo (o que vem depois de "v=" no link). Vazio = a Ajuda não mostra o vídeo.
 */
export const VIDEO_TREINAMENTO: string = "9IilOUQkngI";

export const DURACAO_TREINAMENTO = "20 min";

/** Capítulos do vídeo (início em segundos). Trocou o vídeo? Confira os tempos. */
export const CAPITULOS: { titulo: string; inicio: number }[] = [
  { titulo: "Boas-vindas", inicio: 0 },
  { titulo: "Criar a conta e entrar", inicio: 50 },
  { titulo: "Conhecendo o painel", inicio: 128 },
  { titulo: "WhatsApp e Google Agenda", inicio: 193 },
  { titulo: "Dados da empresa e pagamento", inicio: 275 },
  { titulo: "Serviços e preços", inicio: 326 },
  { titulo: "Profissionais e horários", inicio: 385 },
  { titulo: "Comportamento da IA", inicio: 467 },
  { titulo: "Testar a IA", inicio: 558 },
  { titulo: "Conversas", inicio: 605 },
  { titulo: "Alertas", inicio: 651 },
  { titulo: "Agenda", inicio: 695 },
  { titulo: "Tela da equipe", inicio: 785 },
  { titulo: "Relatório do mês", inicio: 813 },
  { titulo: "Pousada: quartos e regras", inicio: 851 },
  { titulo: "Reservas de quarto", inicio: 911 },
  { titulo: "Restaurante: mesas e horários", inicio: 965 },
  { titulo: "Reservas de mesa", inicio: 1014 },
  { titulo: "Usuários e permissões", inicio: 1051 },
  { titulo: "Assinatura", inicio: 1096 },
  { titulo: "No celular", inicio: 1138 },
  { titulo: "Ajuda e rotina do dia a dia", inicio: 1163 },
];

/** 128 → "2:08" */
export function tempo(segundos: number): string {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}

/** Endereço do player, já tocando a partir do capítulo. O domínio "nocookie" não grava cookie de anúncio. */
export function enderecoDoPlayer(video: string, inicio: number): string {
  const q = new URLSearchParams({ autoplay: "1", start: String(inicio), rel: "0", playsinline: "1", cc_lang_pref: "pt", hl: "pt-BR" });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}?${q}`;
}
