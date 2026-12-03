import { describe, expect, it } from "vitest";
import { assinar, cifrar, decifrar, verificarAssinatura } from "@/lib/cripto";

const CHAVE = "a".repeat(64);

describe("cripto", () => {
  it("cifra e decifra token", () => {
    const pacote = cifrar("refresh-token-secreto", CHAVE);
    expect(pacote).not.toContain("refresh-token-secreto");
    expect(decifrar(pacote, CHAVE)).toBe("refresh-token-secreto");
  });

  it("recusa pacote adulterado", () => {
    const pacote = cifrar("x", CHAVE).split(".");
    pacote[3] = Buffer.from("outro").toString("base64url");
    expect(() => decifrar(pacote.join("."), CHAVE)).toThrow();
  });

  it("state assinado: válido, adulterado e expirado", () => {
    const token = assinar({ empresaId: "e1" }, "segredo");
    expect(verificarAssinatura<{ empresaId: string }>(token, "segredo")?.empresaId).toBe("e1");
    expect(verificarAssinatura(token, "outro-segredo")).toBeNull();
    expect(verificarAssinatura(assinar({ empresaId: "e1" }, "segredo", -10), "segredo")).toBeNull();
  });
});
