import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

let caminho = "/painel/reservas-mesa";
vi.mock("next/navigation", () => ({ usePathname: () => caminho }));

describe("menu lateral marca só a tela aberta", () => {
  it("Reservas de mesa não acende Reservas de quarto (e vice-versa)", async () => {
    const { Menu } = await import("@/app/painel/Menu");
    const atuais = () => [...renderToStaticMarkup(Menu({})).matchAll(/<a [^>]*>/g)]
        .map((m) => m[0])
        .filter((a) => a.includes('aria-current="page"'))
        .map((a) => a.match(/href="([^"]+)"/)?.[1]);
    expect(atuais()).toEqual(["/painel/reservas-mesa"]);
    caminho = "/painel/reservas";
    expect(atuais()).toEqual(["/painel/reservas"]);
    caminho = "/painel";
    expect(atuais()).toEqual(["/painel"]);
  });
});
