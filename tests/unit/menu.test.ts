import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

let caminho = "/painel/reservas-mesa";
vi.mock("next/navigation", () => ({ usePathname: () => caminho }));

describe("menu lateral marca só a tela aberta", () => {
  it("Reservas de mesa não acende Reservas de quarto (e vice-versa)", async () => {
    const { Menu } = await import("@/app/painel/Menu");
    const atuais = () => [...renderToStaticMarkup(Menu({ acesso: { papel: "dono", telas: null, plano: "completo" } })).matchAll(/<a [^>]*>/g)]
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

describe("menu mostra só o plano e as telas liberadas", () => {
  const hrefs = async (acesso: Parameters<typeof import("@/app/painel/Menu").Menu>[0]["acesso"]) => {
    const { Menu } = await import("@/app/painel/Menu");
    return [...renderToStaticMarkup(Menu({ acesso })).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  };

  it("plano Serviços esconde quartos e mesas; plano Reservas esconde agenda e serviços", async () => {
    const servicos = await hrefs({ papel: "dono", telas: null, plano: "servicos" });
    expect(servicos).toContain("/painel/agenda");
    expect(servicos).not.toContain("/painel/quartos");
    expect(servicos).not.toContain("/painel/reservas-mesa");
    const reservas = await hrefs({ papel: "dono", telas: null, plano: "reservas" });
    expect(reservas).toContain("/painel/reservas");
    expect(reservas).not.toContain("/painel/agenda");
    expect(reservas).not.toContain("/painel/servicos");
  });

  it("usuário só da agenda vê Início, Agenda e Ajuda", async () => {
    expect(await hrefs({ papel: "atendente", telas: ["agenda"], plano: "completo" })).toEqual([
      "/painel",
      "/painel/agenda",
      "/painel/ajuda",
    ]);
  });
});
