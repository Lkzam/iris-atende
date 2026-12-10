import { describe, expect, it } from "vitest";
import { limitesDoMes, relatorioDoMes, type AgendamentoDoMes } from "@/lib/relatorio/mes";

const fuso = "America/Sao_Paulo";
const agora = new Date("2026-12-15T15:00:00Z"); // terça 15/12, 12h em Brasília

const ag = (o: Partial<AgendamentoDoMes>): AgendamentoDoMes => ({
  status: "confirmado",
  origem: "ia",
  inicio: new Date("2026-12-10T13:00:00Z"), // quinta, 10h local
  preco_centavos: 5000,
  forma_pagamento: null,
  pagamento_confirmado_em: null,
  lembrete_enviado_em: null,
  cliente_confirmou_em: null,
  servico: "Corte",
  profissional: "Bia",
  ...o,
});

describe("limitesDoMes", () => {
  it("mês no fuso da empresa (dia 1 à 0h de Brasília = 03h UTC)", () => {
    const l = limitesDoMes("2026-12", fuso, agora);
    expect(l.inicio.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(l.fim.toISOString()).toBe("2027-01-01T03:00:00.000Z");
    expect(l.chave).toBe("2026-12");
  });
  it("mês inválido vira o mês atual", () => {
    expect(limitesDoMes("2026-13", fuso, agora).chave).toBe("2026-12");
    expect(limitesDoMes(undefined, fuso, agora).chave).toBe("2026-12");
    expect(limitesDoMes("x'; drop", fuso, agora).chave).toBe("2026-12");
  });
});

describe("relatorioDoMes", () => {
  const r = relatorioDoMes(
    [
      ag({ status: "concluido" }),
      ag({ status: "faltou", origem: "painel", servico: "Barba", preco_centavos: 3000 }),
      ag({}), // passou sem marcação
      ag({ inicio: new Date("2026-12-20T20:00:00Z"), profissional: "Caio" }), // a realizar (domingo 17h)
      ag({ status: "cancelado", lembrete_enviado_em: "2026-12-09T13:00:00Z" }),
      ag({ forma_pagamento: "pix", pagamento_confirmado_em: "2026-12-09T14:00:00Z", status: "concluido" }),
      ag({ forma_pagamento: "pix", inicio: new Date("2026-12-22T13:00:00Z") }),
      ag({ lembrete_enviado_em: "2026-12-09T13:00:00Z", cliente_confirmou_em: "2026-12-09T13:05:00Z", status: "concluido" }),
    ],
    fuso,
    agora,
  );

  it("conta agendados (sem cancelados), quem a IA marcou e o que aconteceu com cada um", () => {
    expect(r.agendados).toBe(7);
    expect(r.cancelados).toBe(1);
    expect(r.pelaIa).toBe(6);
    expect(r.concluidos).toBe(3);
    expect(r.faltas).toBe(1);
    expect(r.semMarcacao).toBe(1);
    expect(r.aRealizar).toBe(2);
  });

  it("taxa de faltas só sobre o que já passou", () => {
    expect(r.taxaFaltas).toBeCloseTo(1 / 5);
  });

  it("faturamento estimado não conta cancelado nem falta", () => {
    expect(r.faturamentoCentavos).toBe(6 * 5000);
  });

  it("Pix recebido (conferido no painel) e a conferir", () => {
    expect(r.pixRecebidos).toEqual({ quantidade: 1, centavos: 5000 });
    expect(r.pixAConferir).toBe(1);
  });

  it("lembretes enviados (até de quem cancelou) e quem confirmou", () => {
    expect(r.lembretesEnviados).toBe(2);
    expect(r.confirmaramPeloLembrete).toBe(1);
  });

  it("rankings por serviço, profissional, dia da semana e hora (no fuso da empresa)", () => {
    expect(r.porServico[0]).toEqual({ nome: "Corte", quantidade: 6, centavos: 30000 });
    expect(r.porServico[1]).toEqual({ nome: "Barba", quantidade: 1, centavos: 0 });
    expect(r.porProfissional.map((p) => p.nome)).toEqual(["Bia", "Caio"]);
    expect(r.porDiaDaSemana[3]).toBe(5); // quinta
    expect(r.porDiaDaSemana[6]).toBe(1); // domingo
    expect(r.porHora[0]).toEqual({ hora: 10, quantidade: 6 });
  });

  it("mês vazio: zeros e taxa de faltas indefinida", () => {
    const v = relatorioDoMes([], fuso, agora);
    expect(v.agendados).toBe(0);
    expect(v.taxaFaltas).toBeNull();
  });
});
