import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// AES-256-GCM para tokens OAuth guardados no banco. Formato: v1.<iv>.<tag>.<cifrado> (base64url).
export function cifrar(texto: string, chaveHex: string): string {
  const chave = Buffer.from(chaveHex, "hex");
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave, iv);
  const cifrado = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  const tag = cifra.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), cifrado.toString("base64url")].join(".");
}

export function decifrar(pacote: string, chaveHex: string): string {
  const [versao, iv, tag, cifrado] = pacote.split(".");
  if (versao !== "v1" || !iv || !tag || !cifrado) throw new Error("Texto cifrado em formato desconhecido.");
  const decifra = createDecipheriv("aes-256-gcm", Buffer.from(chaveHex, "hex"), Buffer.from(iv, "base64url"));
  decifra.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decifra.update(Buffer.from(cifrado, "base64url")), decifra.final()]).toString("utf8");
}

export function sha256(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}

export function segredoAleatorio(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

export function iguaisSemVazarTempo(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// "state" do OAuth assinado: carrega dados sem precisar guardar sessão no servidor.
export function assinar(dados: object, segredo: string, validadeSegundos = 600): string {
  const corpo = Buffer.from(JSON.stringify({ ...dados, exp: Math.floor(Date.now() / 1000) + validadeSegundos })).toString(
    "base64url",
  );
  const assinatura = createHmac("sha256", segredo).update(corpo).digest("base64url");
  return `${corpo}.${assinatura}`;
}

export function verificarAssinatura<T>(token: string, segredo: string): T | null {
  const [corpo, assinatura] = token.split(".");
  if (!corpo || !assinatura) return null;
  const esperada = createHmac("sha256", segredo).update(corpo).digest("base64url");
  if (!iguaisSemVazarTempo(assinatura, esperada)) return null;
  const dados = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")) as T & { exp: number };
  if (dados.exp < Math.floor(Date.now() / 1000)) return null;
  return dados;
}
