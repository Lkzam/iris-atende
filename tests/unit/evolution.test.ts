import { describe, expect, it } from "vitest";
import { lerWebhookEvolution } from "@/lib/whatsapp/evolution";

const mensagem = (data: object) => ({ event: "messages.upsert", instance: "salao-a", data });

describe("webhook da Evolution", () => {
  it("lê mensagem de texto", () => {
    const e = lerWebhookEvolution(
      mensagem({
        key: { remoteJid: "5511999998888@s.whatsapp.net", fromMe: false, id: "ABC" },
        pushName: "Maria",
        message: { conversation: "Oi, quero cortar o cabelo" },
      }),
    );
    expect(e).toMatchObject({ tipo: "mensagem", telefone: "5511999998888", texto: "Oi, quero cortar o cabelo", deMim: false, suportada: true });
  });

  it("lê texto estendido e número vindo de @lid", () => {
    const e = lerWebhookEvolution(
      mensagem({
        key: { remoteJid: "123@lid", remoteJidAlt: "5511988887777@s.whatsapp.net", id: "X" },
        message: { extendedTextMessage: { text: "tem horário amanhã?" } },
      }),
    );
    expect(e).toMatchObject({ tipo: "mensagem", telefone: "5511988887777", texto: "tem horário amanhã?" });
  });

  it("ignora grupo e status", () => {
    expect(lerWebhookEvolution(mensagem({ key: { remoteJid: "123-456@g.us", id: "1" }, message: { conversation: "oi" } })).tipo).toBe("ignorar");
    expect(lerWebhookEvolution(mensagem({ key: { remoteJid: "status@broadcast", id: "2" }, message: { conversation: "oi" } })).tipo).toBe("ignorar");
  });

  it("transforma áudio em aviso para o agente", () => {
    const e = lerWebhookEvolution(
      mensagem({ key: { remoteJid: "5511999998888@s.whatsapp.net", id: "Y" }, messageType: "audioMessage", message: { audioMessage: {} } }),
    );
    expect(e).toMatchObject({ tipo: "mensagem", suportada: false, texto: "[o cliente enviou um áudio]" });
  });

  it("marca mensagem do próprio número", () => {
    const e = lerWebhookEvolution(
      mensagem({ key: { remoteJid: "5511999998888@s.whatsapp.net", fromMe: true, id: "Z" }, message: { conversation: "Pode vir às 10h" } }),
    );
    expect(e).toMatchObject({ tipo: "mensagem", deMim: true });
  });

  it("lê mudança de conexão", () => {
    expect(lerWebhookEvolution({ event: "connection.update", instance: "salao-a", data: { state: "open", wuid: "5511900001111@s.whatsapp.net" } })).toEqual({
      tipo: "conexao",
      instancia: "salao-a",
      estado: "conectado",
      numero: "5511900001111",
    });
  });
});
