import { describe, expect, it } from "vitest";
import { CAPITULOS, enderecoDoPlayer, tempo, VIDEO_TREINAMENTO } from "@/lib/treinamento";

describe("vídeo de treinamento", () => {
  it("o código do vídeo está vazio ou no formato do YouTube (não o link inteiro)", () => {
    expect(VIDEO_TREINAMENTO).toMatch(/^([\w-]{11})?$/);
  });
  it("os capítulos começam em zero e seguem em ordem", () => {
    expect(CAPITULOS[0].inicio).toBe(0);
    for (let i = 1; i < CAPITULOS.length; i++) expect(CAPITULOS[i].inicio).toBeGreaterThan(CAPITULOS[i - 1].inicio);
  });
  it("abre o player sem cookies no ponto certo", () => {
    const u = new URL(enderecoDoPlayer("abcdefghijk", 695));
    expect(u.origin + u.pathname).toBe("https://www.youtube-nocookie.com/embed/abcdefghijk");
    expect(u.searchParams.get("start")).toBe("695");
  });
  it("mostra o tempo em minutos e segundos", () => {
    expect([tempo(0), tempo(128), tempo(1163)]).toEqual(["0:00", "2:08", "19:23"]);
  });
});
