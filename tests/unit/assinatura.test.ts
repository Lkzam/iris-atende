import { describe, expect, it } from "vitest";
import { avisoDoPainel, iaLiberada, situacaoDaAssinatura } from "@/lib/assinatura/situacao";

const agora = new Date("2026-12-20T12:00:00Z");
const dias = (n: number) => new Date(agora.getTime() + n * 86_400_000);
const base: { teste_ate: Date; pago_ate: Date | null; bloqueada: boolean; isenta: boolean } = { teste_ate: dias(3), pago_ate: null, bloqueada: false, isenta: false };
const sit = (a: Partial<typeof base> & Record<string, unknown>, tolerancia = 5) =>
  situacaoDaAssinatura({ ...base, ...a } as never, agora, tolerancia);

describe("situação da assinatura", () => {
  it("empresa nova está no teste grátis e a IA atende", () => {
    const s = sit({});
    expect(s.estado).toBe("teste");
    expect(s.diasRestantes).toBe(3);
    expect(iaLiberada(s)).toBe(true);
  });

  it("pagou: fica ativa até o pago_ate", () => {
    const s = sit({ teste_ate: dias(-20), pago_ate: dias(10) });
    expect(s.estado).toBe("ativa");
    expect(s.validade).toEqual(dias(10));
  });

  it("venceu há 3 dias com 5 de tolerância: ainda atende, com aviso urgente", () => {
    const s = sit({ teste_ate: dias(-40), pago_ate: dias(-3) });
    expect(s.estado).toBe("tolerancia");
    expect(s.diasAteBloquear).toBe(2);
    expect(iaLiberada(s)).toBe(true);
    expect(avisoDoPainel(s)?.urgente).toBe(true);
  });

  it("passou da tolerância: bloqueia a IA", () => {
    const s = sit({ teste_ate: dias(-40), pago_ate: dias(-6) });
    expect(s.estado).toBe("bloqueada");
    expect(s.bloqueioManual).toBe(false);
    expect(iaLiberada(s)).toBe(false);
  });

  it("teste acabou e nunca pagou: tolerância e depois bloqueio", () => {
    expect(sit({ teste_ate: dias(-1) }).estado).toBe("tolerancia");
    expect(sit({ teste_ate: dias(-6) }).estado).toBe("bloqueada");
  });

  it("bloqueio manual corta na hora, mesmo pago", () => {
    const s = sit({ pago_ate: dias(20), bloqueada: true, motivo_bloqueio: "fraude" } as never);
    expect(s.estado).toBe("bloqueada");
    expect(s.bloqueioManual).toBe(true);
    expect(s.motivo).toBe("fraude");
  });

  it("isenta nunca bloqueia, nem vencida há meses", () => {
    const s = sit({ teste_ate: dias(-200), isenta: true });
    expect(s.estado).toBe("isenta");
    expect(iaLiberada(s)).toBe(true);
    expect(avisoDoPainel(s)).toBeNull();
  });

  it("tolerância zero: bloqueia logo depois da validade", () => {
    expect(sit({ teste_ate: dias(-1) }, 0).estado).toBe("bloqueada");
  });

  it("aviso do teste só aparece nos últimos 3 dias", () => {
    expect(avisoDoPainel(sit({ teste_ate: dias(5) }))).toBeNull();
    expect(avisoDoPainel(sit({ teste_ate: dias(2) }))?.texto).toContain("2 dias");
    expect(avisoDoPainel(sit({ teste_ate: dias(0.2) }))?.texto).toContain("1 dia");
  });
});
