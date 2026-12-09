// Cliente da Evolution API (WhatsApp por QR Code) e leitura do webhook.
// Não importa env: recebe a configuração, para ser testável.

export interface ConfigEvolution {
  url: string;
  apiKey: string;
}

export type EventoWhatsApp =
  | {
      tipo: "mensagem";
      instancia: string;
      waMessageId: string;
      telefone: string;
      nome: string | null;
      texto: string;
      deMim: boolean; // enviada pelo próprio número da empresa (celular ou API)
      suportada: boolean; // false = áudio, foto, figurinha... (texto vira um aviso para o agente)
      enviadaEm: Date | null; // hora em que a mensagem foi escrita no WhatsApp (pode ser bem antes de chegar aqui)
    }
  | { tipo: "conexao"; instancia: string; estado: "conectado" | "desconectado" | "conectando"; numero: string | null }
  | { tipo: "ignorar"; motivo: string };

const DESCRICAO_MIDIA: Record<string, string> = {
  audioMessage: "[o cliente enviou um áudio]",
  pttMessage: "[o cliente enviou um áudio]",
  imageMessage: "[o cliente enviou uma imagem]",
  videoMessage: "[o cliente enviou um vídeo]",
  documentMessage: "[o cliente enviou um documento]",
  stickerMessage: "[o cliente enviou uma figurinha]",
  locationMessage: "[o cliente enviou uma localização]",
  contactMessage: "[o cliente enviou um contato]",
};

export function apenasDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

function telefoneDoJid(jid: string): string | null {
  // Só conversa individual: grupo, status, canal e broadcast não são atendimento.
  if (!/@(s\.whatsapp\.net|c\.us)$/.test(jid)) return null;
  const digitos = apenasDigitos(jid.split("@")[0].split(":")[0]);
  return digitos.length >= 8 && digitos.length <= 15 ? digitos : null;
}

/** messageTimestamp do WhatsApp: segundos desde 1970 (número, texto ou {low, high} do protobuf). */
function lerHorario(valor: unknown): Date | null {
  let segundos: number | null = null;
  if (typeof valor === "number") segundos = valor;
  else if (typeof valor === "string" && /^\d+$/.test(valor)) segundos = Number(valor);
  else if (valor && typeof valor === "object" && typeof (valor as { low?: unknown }).low === "number") {
    segundos = (valor as { low: number }).low >>> 0;
  }
  // Abaixo de 2020 ou absurdo: trata como "sem horário".
  return segundos && segundos > 1_577_836_800 && segundos < 10_000_000_000 ? new Date(segundos * 1000) : null;
}

/** Converte o corpo do webhook da Evolution (v2) num evento simples. */
export function lerWebhookEvolution(corpo: unknown): EventoWhatsApp {
  if (!corpo || typeof corpo !== "object") return { tipo: "ignorar", motivo: "corpo vazio" };
  const b = corpo as Record<string, unknown>;
  const evento = String(b.event ?? "").toLowerCase().replace(/_/g, ".");
  const instancia = String(b.instance ?? "");
  if (!instancia) return { tipo: "ignorar", motivo: "sem instância" };

  if (evento === "connection.update") {
    const d = (b.data ?? {}) as Record<string, unknown>;
    const estado = String(d.state ?? "");
    const numero = typeof d.wuid === "string" ? apenasDigitos(d.wuid.split("@")[0]) : null;
    return {
      tipo: "conexao",
      instancia,
      estado: estado === "open" ? "conectado" : estado === "connecting" ? "conectando" : "desconectado",
      numero,
    };
  }

  if (evento !== "messages.upsert") return { tipo: "ignorar", motivo: `evento ${evento}` };

  const bruto = Array.isArray(b.data) ? b.data[0] : b.data;
  if (!bruto || typeof bruto !== "object") return { tipo: "ignorar", motivo: "sem dados" };
  const d = bruto as {
    key?: { remoteJid?: string; remoteJidAlt?: string; senderPn?: string; fromMe?: boolean; id?: string };
    pushName?: string;
    message?: Record<string, unknown>;
    messageType?: string;
    messageTimestamp?: unknown;
  };
  const chave = d.key ?? {};
  if (!chave.id) return { tipo: "ignorar", motivo: "sem id" };

  // WhatsApp novo pode mandar @lid (identificador sem número); o número real vem em remoteJidAlt/senderPn.
  let jid = String(chave.remoteJid ?? "");
  if (jid.endsWith("@lid")) jid = String(chave.remoteJidAlt ?? chave.senderPn ?? "");
  const telefone = telefoneDoJid(jid);
  if (!telefone) return { tipo: "ignorar", motivo: "não é conversa individual" };

  const msg = d.message ?? {};
  const extendido = msg.extendedTextMessage as { text?: string } | undefined;
  let texto = typeof msg.conversation === "string" ? msg.conversation : (extendido?.text ?? "");
  let suportada = true;
  if (!texto) {
    const tipoMidia = d.messageType ?? Object.keys(msg).find((k) => k in DESCRICAO_MIDIA) ?? "";
    const legenda = (msg[tipoMidia] as { caption?: string } | undefined)?.caption;
    if (legenda) {
      texto = legenda;
    } else if (DESCRICAO_MIDIA[tipoMidia]) {
      texto = DESCRICAO_MIDIA[tipoMidia];
      suportada = false;
    } else if (msg.reactionMessage || msg.protocolMessage || tipoMidia === "reactionMessage") {
      return { tipo: "ignorar", motivo: "reação ou mensagem de protocolo" };
    } else {
      texto = "[o cliente enviou uma mensagem que não é texto]";
      suportada = false;
    }
  }

  return {
    tipo: "mensagem",
    instancia,
    waMessageId: chave.id,
    telefone,
    nome: d.pushName?.trim() || null,
    texto: texto.trim().slice(0, 4000),
    deMim: Boolean(chave.fromMe),
    suportada,
    enviadaEm: lerHorario(d.messageTimestamp),
  };
}

async function chamar<T>(cfg: ConfigEvolution, metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const resposta = await fetch(`${cfg.url.replace(/\/+$/, "")}${caminho}`, {
    method: metodo,
    headers: { apikey: cfg.apiKey, "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await resposta.text();
  if (!resposta.ok) throw new Error(`Evolution ${metodo} ${caminho}: HTTP ${resposta.status} ${texto.slice(0, 300)}`);
  return (texto ? JSON.parse(texto) : {}) as T;
}

/** Envia texto. Devolve o ID da mensagem no WhatsApp (para reconhecer o eco no webhook). */
export async function enviarTexto(cfg: ConfigEvolution, instancia: string, telefone: string, texto: string) {
  const r = await chamar<{ key?: { id?: string } }>(cfg, "POST", `/message/sendText/${encodeURIComponent(instancia)}`, {
    number: apenasDigitos(telefone),
    text: texto,
  });
  return { waMessageId: r.key?.id ?? null };
}

const EVENTOS_WEBHOOK = ["MESSAGES_UPSERT", "CONNECTION_UPDATE"];

export async function criarInstancia(cfg: ConfigEvolution, instancia: string, urlWebhook: string) {
  await chamar(cfg, "POST", "/instance/create", {
    instanceName: instancia,
    integration: "WHATSAPP-BAILEYS",
    qrcode: true,
    webhook: { url: urlWebhook, byEvents: false, base64: false, events: EVENTOS_WEBHOOK },
  });
  await configurarWebhook(cfg, instancia, urlWebhook);
}

export async function configurarWebhook(cfg: ConfigEvolution, instancia: string, urlWebhook: string) {
  await chamar(cfg, "POST", `/webhook/set/${encodeURIComponent(instancia)}`, {
    webhook: { enabled: true, url: urlWebhook, byEvents: false, base64: false, events: EVENTOS_WEBHOOK },
  });
}

/** QR Code (imagem base64) para parear o WhatsApp da empresa. */
export async function obterQrCode(cfg: ConfigEvolution, instancia: string) {
  const r = await chamar<{ base64?: string; code?: string; pairingCode?: string }>(
    cfg,
    "GET",
    `/instance/connect/${encodeURIComponent(instancia)}`,
  );
  return { imagem: r.base64 ?? null, pairingCode: r.pairingCode ?? null };
}

export async function estadoConexao(cfg: ConfigEvolution, instancia: string) {
  const r = await chamar<{ instance?: { state?: string } }>(
    cfg,
    "GET",
    `/instance/connectionState/${encodeURIComponent(instancia)}`,
  );
  const estado = r.instance?.state;
  return estado === "open" ? "conectado" : estado === "connecting" ? "conectando" : "desconectado";
}

export async function desconectar(cfg: ConfigEvolution, instancia: string) {
  await chamar(cfg, "DELETE", `/instance/logout/${encodeURIComponent(instancia)}`);
}
