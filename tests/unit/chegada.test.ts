import { describe, expect, it } from "vitest";
import { antigaDemaisParaIa, fimDaPausa, horarioDaMensagem } from "@/lib/atendimento/chegada";

const agora = new Date("2026-12-09T13:40:00Z");
const horasAtras = (h: number) => new Date(agora.getTime() - h * 3_600_000);

describe("hora da mensagem no WhatsApp", () => {
  it("sem horário ou com horário no futuro (relógio errado) vale agora", () => {
    expect(horarioDaMensagem(null, agora)).toEqual(agora);
    expect(horarioDaMensagem(new Date(agora.getTime() + 60_000), agora)).toEqual(agora);
    expect(horarioDaMensagem(horasAtras(1), agora)).toEqual(horasAtras(1));
  });

  it("áudio de domingo que só chegou na quarta (depois de reconectar) não vai para a IA", () => {
    expect(antigaDemaisParaIa(horasAtras(66), agora)).toBe(true);
    expect(antigaDemaisParaIa(horasAtras(7), agora)).toBe(true);
  });

  it("mensagem recente ou um pouco atrasada ainda vai para a IA", () => {
    expect(antigaDemaisParaIa(null, agora)).toBe(false);
    expect(antigaDemaisParaIa(horasAtras(0.01), agora)).toBe(false);
    expect(antigaDemaisParaIa(horasAtras(5), agora)).toBe(false);
  });

  it("a pausa de 12 h conta da hora em que o atendente respondeu, não da hora em que chegou aqui", () => {
    expect(fimDaPausa(null, agora)).toEqual(new Date(agora.getTime() + 12 * 3_600_000));
    expect(fimDaPausa(horasAtras(3), agora)).toEqual(new Date(agora.getTime() + 9 * 3_600_000));
    // resposta de domingo: a pausa já acabou
    expect(fimDaPausa(horasAtras(66), agora).getTime()).toBeLessThan(agora.getTime());
  });
});
