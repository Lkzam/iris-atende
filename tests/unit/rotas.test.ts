import { beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "@/lib/cripto";

// --- falsos -------------------------------------------------------------------------------
const estado = vi.hoisted(() => ({
  canal: null as Record<string, unknown> | null,
  consultas: [] as { tabela: string; filtros: [string, unknown][]; update?: unknown }[],
  agendados: [] as (() => Promise<void>)[],
}));

/** Supabase falso: guarda filtros e devolve o canal configurado. */
vi.mock("@/lib/supabase/admin", () => ({
  supabaseAdmin: () => ({
    from(tabela: string) {
      const q = { tabela, filtros: [] as [string, unknown][], update: undefined as unknown };
      estado.consultas.push(q);
      const cadeia = {
        select: () => cadeia,
        update: (v: unknown) => ((q.update = v), cadeia),
        eq: (c: string, v: unknown) => (q.filtros.push([c, v]), cadeia),
        maybeSingle: async () => {
          const hash = q.filtros.find(([c]) => c === "webhook_token_hash")?.[1];
          return { data: estado.canal && hash === estado.canal.webhook_token_hash ? estado.canal : null };
        },
        then: (ok: (v: unknown) => void) => ok({ data: null, error: null }),
      };
      return cadeia;
    },
  }),
}));

const registrarMensagem = vi.fn();
vi.mock("@/lib/atendimento/entrada", () => ({ registrarMensagem: (...a: unknown[]) => registrarMensagem(...a) }));
const processarConversa = vi.fn(async () => "respondido");
vi.mock("@/lib/atendimento/worker", () => ({
  processarConversa: (...a: unknown[]) => processarConversa(...(a as [])),
  processarPendentesAtrasadas: async () => 1,
}));
vi.mock("@/lib/atendimento/avisos", () => ({ reenviarAvisosPendentes: async () => 2 }));
vi.mock("@/lib/atendimento/reenvio", () => ({ reenviarRespostasPendentes: async () => 4 }));
vi.mock("@/lib/atendimento/sincronizacao", () => ({ sincronizarPendentes: async () => 3 }));
vi.mock("@/lib/atendimento/lembretes", () => ({ enviarLembretes: async () => 5 }));
vi.mock("@/lib/reservas/varredura", () => ({ expirarSinaisVencidos: async () => 6, enviarLembretesDeReserva: async () => 7 }));
vi.mock("@/lib/reservas/google", () => ({ sincronizarReservasPendentes: async () => 8 }));
vi.mock("@/lib/mesas/varredura", () => ({ enviarLembretesDeMesa: async () => 9 }));
vi.mock("@/lib/mesas/google", () => ({ sincronizarReservasMesaPendentes: async () => 10 }));
vi.mock("@/lib/atendimento/queda-aviso", () => ({
  avisarQuedasDeWhatsApp: async () => {
    throw new Error("SMTP fora do ar");
  },
}));
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => estado.agendados.push(fn) }));

const { POST } = await import("@/app/api/webhooks/evolution/[token]/route");
const { GET: varrer } = await import("@/app/api/worker/varrer/route");

const TOKEN = "segredo-do-canal-123";
const params = (token: string) => ({ params: Promise.resolve({ token }) });
const req = (corpo: unknown) =>
  new Request("http://x/api/webhooks/evolution/t", { method: "POST", body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });

const mensagemEvolution = (instancia: string) => ({
  event: "messages.upsert",
  instance: instancia,
  data: {
    key: { remoteJid: "5511999990000@s.whatsapp.net", fromMe: false, id: "WAID1" },
    pushName: "Maria",
    message: { conversation: "oi" },
  },
});

beforeEach(() => {
  process.env.DEBOUNCE_SEGUNDOS = "0";
  process.env.CRON_SECRET = "cron-secreto-de-teste-1234";
  estado.canal = {
    id: "canal-1",
    empresa_id: "empresa-1",
    tipo: "evolution",
    instancia: "inst-1",
    status: "conectado",
    numero: "5511888880000",
    ativo: true,
    webhook_token_hash: sha256(TOKEN),
  };
  estado.consultas = [];
  estado.agendados = [];
  registrarMensagem.mockReset();
  processarConversa.mockClear();
});

describe("webhook da Evolution", () => {
  it("segredo errado: 401 e nada é gravado", async () => {
    const r = await POST(req(mensagemEvolution("inst-1")), params("outro-segredo"));
    expect(r.status).toBe(401);
    expect(registrarMensagem).not.toHaveBeenCalled();
  });

  it("só o hash do segredo é usado na busca (o segredo não vai ao banco)", async () => {
    registrarMensagem.mockResolvedValue({ acao: "nada", motivo: "teste" });
    await POST(req(mensagemEvolution("inst-1")), params(TOKEN));
    const filtros = estado.consultas.flatMap((q) => q.filtros.map(([, v]) => v));
    expect(filtros).toContain(sha256(TOKEN));
    expect(filtros).not.toContain(TOKEN);
  });

  it("canal desativado: 401", async () => {
    estado.canal!.ativo = false;
    expect((await POST(req(mensagemEvolution("inst-1")), params(TOKEN))).status).toBe(401);
  });

  it("segredo de um canal com instância de outro: 401", async () => {
    const r = await POST(req(mensagemEvolution("inst-de-outra-empresa")), params(TOKEN));
    expect(r.status).toBe(401);
    expect(registrarMensagem).not.toHaveBeenCalled();
  });

  it("JSON inválido: 400", async () => {
    expect((await POST(req("{nao é json"), params(TOKEN))).status).toBe(400);
  });

  it("mensagem válida: grava com o canal do segredo e agenda o processamento", async () => {
    registrarMensagem.mockResolvedValue({ acao: "processar", conversaId: "conv-1" });
    const r = await POST(req(mensagemEvolution("inst-1")), params(TOKEN));
    expect(r.status).toBe(200);
    const [canal, msg] = registrarMensagem.mock.calls[0];
    expect(canal.empresa_id).toBe("empresa-1"); // empresa vem do canal, não do corpo
    expect(msg).toMatchObject({ telefone: "5511999990000", texto: "oi", waMessageId: "WAID1" });
    expect(estado.agendados).toHaveLength(1);
    await estado.agendados[0]();
    expect(processarConversa).toHaveBeenCalledWith("conv-1", { esperarSilencioMs: 0 });
  });

  it("mensagem repetida: não agenda processamento", async () => {
    registrarMensagem.mockResolvedValue({ acao: "nada", motivo: "mensagem repetida" });
    await POST(req(mensagemEvolution("inst-1")), params(TOKEN));
    expect(estado.agendados).toHaveLength(0);
  });

  it("evento de conexão atualiza o status do próprio canal", async () => {
    const r = await POST(
      req({ event: "connection.update", instance: "inst-1", data: { state: "close" } }),
      params(TOKEN),
    );
    expect(r.status).toBe(200);
    const atualizacao = estado.consultas.find((q) => q.update);
    expect(atualizacao?.update).toMatchObject({ status: "desconectado" });
    // Estava conectado: guarda a hora da queda (a varredura avisa por e-mail se não voltar).
    expect(atualizacao?.update).toHaveProperty("desconectado_em");
    expect(atualizacao?.filtros).toContainEqual(["id", "canal-1"]);
  });
});

describe("varredura (cron)", () => {
  const chamar = (auth?: string) =>
    varrer(new Request("http://x/api/worker/varrer", { headers: auth ? { authorization: auth } : {} }));

  it("sem segredo ou com segredo errado: 401", async () => {
    expect((await chamar()).status).toBe(401);
    expect((await chamar("Bearer errado")).status).toBe(401);
    expect((await chamar(process.env.CRON_SECRET)).status).toBe(401); // sem o "Bearer "
  });

  it("com o segredo: roda todas as filas; uma falhar não derruba as outras", async () => {
    const r = await chamar(`Bearer ${process.env.CRON_SECRET}`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, conversas: 1, respostas: 4, avisos: 2, agenda: 3, lembretes: 5, quedas: -1, sinais: 6, lembretesReserva: 7, reservasGoogle: 8, lembretesMesa: 9, mesasGoogle: 10 });
  });
});
