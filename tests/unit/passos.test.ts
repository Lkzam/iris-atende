import { describe, expect, it } from "vitest";
import { ehPasso, lerCampos, PASSOS } from "@/app/painel/fluxo/passos";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("mapa do atendimento: o que cada bloco salva", () => {
  it("só aceita ids de passos conhecidos", () => {
    expect(ehPasso("cancelar")).toBe(true);
    expect(ehPasso("__proto__")).toBe(false);
    expect(ehPasso("toString")).toBe(false);
  });

  it("checkbox ausente desliga; só os campos do passo são lidos", () => {
    expect(lerCampos(PASSOS.cancelar, form({ ia_ativa: "on", empresa_id: "outra" }))).toEqual({ ia_pode_cancelar: false });
    expect(lerCampos(PASSOS.cancelar, form({ ia_pode_cancelar: "on" }))).toEqual({ ia_pode_cancelar: true });
  });

  it("valida números e opções", () => {
    expect(lerCampos(PASSOS.prazo, form({ antecedencia_alteracao_horas: "24" }))).toEqual({ antecedencia_alteracao_horas: 24 });
    expect(() => lerCampos(PASSOS.prazo, form({ antecedencia_alteracao_horas: "999" }))).toThrow();
    expect(() => lerCampos(PASSOS.horarios, form({ intervalo_slots_min: "7", antecedencia_min_horas: "2", janela_dias: "30" }))).toThrow();
  });

  it("lembrete: só as horas que o banco aceita", () => {
    expect(lerCampos(PASSOS.lembrete, form({ lembrete_ativo: "on", lembrete_horas: "24" }))).toEqual({ lembrete_ativo: true, lembrete_horas: 24 });
    expect(() => lerCampos(PASSOS.lembrete, form({ lembrete_ativo: "on", lembrete_horas: "5" }))).toThrow();
  });

  it("nome da assistente não pode ficar vazio; textos têm limite", () => {
    expect(() => lerCampos(PASSOS.boas_vindas, form({ nome_assistente: "  ", boas_vindas: "" }))).toThrow();
    expect(() => lerCampos(PASSOS.tom, form({ tom: "x".repeat(601) }))).toThrow();
  });

  it("todo campo editável é uma coluna liberada para o painel em config_ia", () => {
    const liberadas = new Set([
      "nome_assistente", "tom", "boas_vindas", "faq", "regras", "antecedencia_min_horas", "janela_dias", "intervalo_slots_min",
      "ia_ativa", "ia_pode_remarcar", "ia_pode_cancelar", "antecedencia_alteracao_horas", "pedir_nome",
      "pagamento_perguntar", "pagamento_pix_chave", "pagamento_pix_titular", "pagamento_instrucoes",
      "lembrete_ativo", "lembrete_horas", // migração 0011
    ]);
    for (const p of Object.values(PASSOS)) for (const c of p.campos) expect(liberadas.has(c.nome)).toBe(true);
  });
});
