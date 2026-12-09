import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  sincronizadas: [] as string[],
  assinaturaConhecida: null as { empresa_id: string } | null,
}));

vi.mock("@/lib/assinatura/servidor", () => ({
  sincronizarPagamentos: async (empresaId: string) => {
    estado.sincronizadas.push(empresaId);
    return { novos: 1, validade: "2027-01-01T00:00:00Z" };
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from: () => {
      const cadeia = { select: () => cadeia, eq: () => cadeia, maybeSingle: async () => ({ data: estado.assinaturaConhecida }) };
      return cadeia;
    },
  }),
}));

const { POST } = await import("@/app/api/asaas/webhook/route");

const TOKEN = "token-do-webhook-asaas-123456";
const EMPRESA = "0af56287-1111-4222-8333-444455556666";
const chamar = (corpo: unknown, token: string | null = TOKEN) =>
  POST(
    new Request("http://x/api/asaas/webhook", {
      method: "POST",
      headers: token === null ? {} : { "asaas-access-token": token },
      body: JSON.stringify(corpo),
    }),
  );
const pago = (payment: object, event = "PAYMENT_RECEIVED") => ({ event, payment });

beforeEach(() => {
  process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
  estado.sincronizadas = [];
  estado.assinaturaConhecida = null;
});

describe("webhook do Asaas", () => {
  it("sem token ou com token errado: 401 e não sincroniza nada", async () => {
    expect((await chamar(pago({ externalReference: `IRIS:${EMPRESA}` }), null)).status).toBe(401);
    expect((await chamar(pago({ externalReference: `IRIS:${EMPRESA}` }), "errado")).status).toBe(401);
    expect(estado.sincronizadas).toEqual([]);
  });

  it("sem o token configurado no servidor: recusa (503)", async () => {
    delete process.env.ASAAS_WEBHOOK_TOKEN;
    expect((await chamar(pago({ externalReference: `IRIS:${EMPRESA}` }))).status).toBe(503);
  });

  it("pagamento do Iris: sincroniza a empresa da referência", async () => {
    const r = await chamar(pago({ externalReference: `IRIS:${EMPRESA}` }));
    expect(r.status).toBe(200);
    expect(estado.sincronizadas).toEqual([EMPRESA]);
  });

  it("pagamento do XMLBOT ou do Verificador (mesma conta): 200 e ignora", async () => {
    for (const ref of ["XMLBOT:abc", "VERIF:123", "VERIFCHAVE:x", null]) {
      const r = await chamar(pago({ externalReference: ref, subscription: "sub_de_outro" }));
      expect(r.status).toBe(200);
    }
    expect(estado.sincronizadas).toEqual([]);
  });

  it("referência IRIS: com id que não é uuid é ignorada", async () => {
    await chamar(pago({ externalReference: "IRIS:'; drop table assinaturas;--" }));
    expect(estado.sincronizadas).toEqual([]);
  });

  it("sem referência mas com assinatura conhecida: acha a empresa pela assinatura", async () => {
    estado.assinaturaConhecida = { empresa_id: EMPRESA };
    await chamar(pago({ subscription: "sub_123" }, "PAYMENT_CONFIRMED"));
    expect(estado.sincronizadas).toEqual([EMPRESA]);
  });

  it("outros eventos (vencida, criada...) não fazem nada", async () => {
    const r = await chamar(pago({ externalReference: `IRIS:${EMPRESA}` }, "PAYMENT_OVERDUE"));
    expect(r.status).toBe(200);
    expect(estado.sincronizadas).toEqual([]);
  });
});
