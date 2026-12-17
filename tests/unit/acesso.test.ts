import { describe, expect, it } from "vitest";
import { lerGrupos, podeAbrir, temModulo, type Acesso } from "@/lib/acesso";

const dono: Acesso = { papel: "dono", telas: ["agenda"], plano: "completo" };
const so = (telas: string[] | null, plano: Acesso["plano"] = "completo"): Acesso => ({ papel: "atendente", telas, plano });

describe("acesso às telas", () => {
  it("dono vê tudo do plano, inclusive usuários; convidado nunca vê usuários", () => {
    expect(podeAbrir(dono, "/painel/usuarios")).toBe(true);
    expect(podeAbrir(dono, "/painel/ia")).toBe(true);
    expect(podeAbrir(so(null), "/painel/usuarios")).toBe(false);
  });

  it("convidado sem lista (null) vê tudo menos usuários; com lista, só os grupos marcados", () => {
    expect(podeAbrir(so(null), "/painel/empresa")).toBe(true);
    const agenda = so(["agenda"]);
    expect(podeAbrir(agenda, "/painel/agenda")).toBe(true);
    expect(podeAbrir(agenda, "/painel/agenda/novo")).toBe(true);
    expect(podeAbrir(agenda, "/equipe")).toBe(true);
    expect(podeAbrir(agenda, "/painel/conversas/123")).toBe(false);
    expect(podeAbrir(agenda, "/painel/ia")).toBe(false);
    expect(podeAbrir(agenda, "/painel/assinatura")).toBe(false);
    expect(podeAbrir(agenda, "/painel")).toBe(true);
    expect(podeAbrir(agenda, "/painel/ajuda")).toBe(true);
  });

  it("reservas-mesa e reservas são telas diferentes do mesmo grupo", () => {
    const r = so(["reservas"]);
    expect(podeAbrir(r, "/painel/reservas")).toBe(true);
    expect(podeAbrir(r, "/painel/reservas-mesa")).toBe(true);
    expect(podeAbrir(r, "/painel/relatorio")).toBe(false);
  });

  it("o plano corta a tela até para o dono", () => {
    expect(podeAbrir({ ...dono, plano: "servicos" }, "/painel/quartos")).toBe(false);
    expect(podeAbrir({ ...dono, plano: "servicos" }, "/painel/reservas-mesa")).toBe(false);
    expect(podeAbrir({ ...dono, plano: "reservas" }, "/painel/agenda")).toBe(false);
    expect(podeAbrir({ ...dono, plano: "reservas" }, "/equipe")).toBe(false);
    expect(podeAbrir({ ...dono, plano: "reservas" }, "/painel/conversas")).toBe(true);
    expect(temModulo(null, "reservas")).toBe(true); // sem plano lido = completo
  });

  it("formulário só aceita grupos conhecidos", () => {
    const f = new FormData();
    for (const t of ["agenda", "usuarios", "dono", "agenda", "__proto__"]) f.append("tela", t);
    expect(lerGrupos(f)).toEqual(["agenda"]);
  });
});

import { numeroDeAviso } from "@/lib/atendimento/formatos";
describe("WhatsApp de aviso do profissional", () => {
  it("normaliza e ignora o que não é número de celular", () => {
    expect(numeroDeAviso("(11) 99999-8888")).toBe("5511999998888");
    expect(numeroDeAviso("55 11 99999-8888")).toBe("5511999998888");
    expect(numeroDeAviso("")).toBe("");
    expect(numeroDeAviso("123")).toBe("");
    expect(numeroDeAviso(null)).toBe("");
  });
});
