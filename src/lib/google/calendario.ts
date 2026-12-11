import { DateTime } from "luxon";

// Chamadas HTTP à Google Calendar API (sem SDK). Não importa env: recebe credenciais.

export const ESCOPOS_GOOGLE = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

export interface CredenciaisApp {
  clientId: string;
  clientSecret: string;
}

export class ErroGoogle extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function google<T>(token: string, metodo: string, url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await r.text();
  if (!r.ok) throw new ErroGoogle(`Google ${metodo} ${new URL(url).pathname}: HTTP ${r.status} ${texto.slice(0, 300)}`, r.status);
  return (texto ? JSON.parse(texto) : {}) as T;
}

export function urlAutorizacao(app: CredenciaisApp, redirectUri: string, state: string): string {
  const p = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: ESCOPOS_GOOGLE.join(" "),
    access_type: "offline",
    prompt: "consent", // garante refresh_token mesmo se a pessoa já autorizou antes
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

interface RespostaToken {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function token(corpo: Record<string, string>): Promise<RespostaToken> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  const dados = (await r.json()) as RespostaToken & { error?: string; error_description?: string };
  if (!r.ok || !dados.access_token) {
    throw new ErroGoogle(`OAuth Google: ${dados.error_description ?? dados.error ?? r.status}`, r.status);
  }
  return dados;
}

export function trocarCodigo(app: CredenciaisApp, codigo: string, redirectUri: string) {
  return token({
    code: codigo,
    client_id: app.clientId,
    client_secret: app.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
}

export function renovarAcesso(app: CredenciaisApp, refreshToken: string) {
  return token({
    refresh_token: refreshToken,
    client_id: app.clientId,
    client_secret: app.clientSecret,
    grant_type: "refresh_token",
  });
}

export async function emailDaConta(accessToken: string): Promise<string | null> {
  const r = await google<{ email?: string }>(accessToken, "GET", "https://www.googleapis.com/oauth2/v2/userinfo");
  return r.email ?? null;
}

export async function listarCalendarios(accessToken: string) {
  const r = await google<{ items?: { id: string; summary: string; primary?: boolean; accessRole: string }[] }>(
    accessToken,
    "GET",
    "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer",
  );
  return (r.items ?? []).map((c) => ({ id: c.id, nome: c.summary, principal: Boolean(c.primary) }));
}

interface EventoGoogle {
  id: string;
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

/**
 * Períodos ocupados por eventos que NÃO foram criados pelo sistema (marcados à mão na agenda).
 * Os eventos do sistema ficam de fora porque o banco já sabe deles, e numa agenda compartilhada
 * o evento da Ana não pode bloquear o horário do João.
 */
export async function ocupadosManuais(
  accessToken: string,
  calendario: string,
  inicio: Date,
  fim: Date,
  fuso: string,
): Promise<{ inicio: Date; fim: Date }[]> {
  const ocupados: { inicio: Date; fim: Date }[] = [];
  let pagina: string | undefined;
  do {
    const p = new URLSearchParams({
      timeMin: inicio.toISOString(),
      timeMax: fim.toISOString(),
      singleEvents: "true",
      maxResults: "250",
      timeZone: fuso,
      ...(pagina ? { pageToken: pagina } : {}),
    });
    const r = await google<{ items?: EventoGoogle[]; nextPageToken?: string }>(accessToken, "GET", `${urlEventos(calendario)}?${p}`);
    for (const ev of r.items ?? []) {
      if (ev.status === "cancelled" || ev.transparency === "transparent" || ev.id.startsWith("iris")) continue;
      const comeco = ev.start?.dateTime ?? (ev.start?.date ? `${ev.start.date}T00:00:00` : null);
      const termino = ev.end?.dateTime ?? (ev.end?.date ? `${ev.end.date}T00:00:00` : null);
      if (!comeco || !termino) continue;
      // Evento de dia inteiro vem sem fuso: interpreta no fuso da empresa.
      const lerData = (t: string) => (/[zZ]|[+-]\d{2}:\d{2}$/.test(t) ? new Date(t) : dataNoFuso(t, fuso));
      ocupados.push({ inicio: lerData(comeco), fim: lerData(termino) });
    }
    pagina = r.nextPageToken;
  } while (pagina);
  return ocupados;
}

function dataNoFuso(isoLocal: string, fuso: string): Date {
  return DateTime.fromISO(isoLocal, { zone: fuso }).toJSDate();
}

export interface DadosEvento {
  id: string; // ID determinístico (vem do agendamento): repetir a criação não duplica o evento
  titulo: string;
  descricao: string;
  inicio: Date;
  fim: Date;
  fuso: string;
  /** Evento de dia inteiro (reserva de hospedagem): datas AAAA-MM-DD, o fim é exclusivo (dia da saída). */
  dias?: { inicio: string; fim: string };
}

/** ID de evento aceito pelo Google (base32hex: 0-9 e a-v). O UUID sem hífens serve. */
export function idEventoDoAgendamento(agendamentoId: string): string {
  return `iris${agendamentoId.replace(/-/g, "").toLowerCase()}`;
}

function corpoEvento(e: DadosEvento) {
  return {
    id: e.id,
    summary: e.titulo,
    description: e.descricao,
    ...(e.dias
      ? { start: { date: e.dias.inicio }, end: { date: e.dias.fim }, transparency: "transparent" }
      : { start: { dateTime: e.inicio.toISOString(), timeZone: e.fuso }, end: { dateTime: e.fim.toISOString(), timeZone: e.fuso } }),
    status: "confirmed",
  };
}

const urlEventos = (calendario: string) =>
  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendario)}/events`;

/** Cria ou atualiza (upsert) o evento. Recupera a falha parcial "criou no Google mas a resposta se perdeu". */
export async function salvarEvento(accessToken: string, calendario: string, e: DadosEvento): Promise<string> {
  try {
    await google(accessToken, "POST", urlEventos(calendario), corpoEvento(e));
  } catch (erro) {
    if (!(erro instanceof ErroGoogle) || erro.status !== 409) throw erro;
    // Já existe (inclusive cancelado): atualiza com os dados atuais.
    await google(accessToken, "PUT", `${urlEventos(calendario)}/${e.id}`, corpoEvento(e));
  }
  return e.id;
}

export async function cancelarEvento(accessToken: string, calendario: string, eventoId: string) {
  try {
    await google(accessToken, "DELETE", `${urlEventos(calendario)}/${eventoId}`);
  } catch (erro) {
    if (erro instanceof ErroGoogle && (erro.status === 404 || erro.status === 410)) return; // já não existe
    throw erro;
  }
}
