import { describe, expect, it } from "vitest";
import { definicoesDaEmpresa } from "@/lib/agente/ferramentas";

const DEFINICOES_FERRAMENTAS = definicoesDaEmpresa(true, true);

// A API da Anthropic recusa a chamada INTEIRA se o esquema de uma ferramenta for inválido (aconteceu em 04/12/2026:
// enum ["pix","presencial",null] com type ["string","null"] derrubou todas as respostas). Estas regras imitam a validação.
type Esquema = { type?: string | string[]; enum?: unknown[]; properties?: Record<string, Esquema>; items?: Esquema };

const tipoDe = (v: unknown) => (v === null ? "null" : Number.isInteger(v) ? "integer" : typeof v);

function problemas(nome: string, e: Esquema): string[] {
  const erros: string[] = [];
  if (e.enum) {
    if (Array.isArray(e.type)) erros.push(`${nome}: enum junto com type em lista (${e.type.join(",")})`);
    for (const v of e.enum) {
      const t = tipoDe(v);
      const aceitos = ([] as string[]).concat(e.type ?? []);
      if (aceitos.length && !aceitos.includes(t) && !(t === "integer" && aceitos.includes("number"))) {
        erros.push(`${nome}: valor ${JSON.stringify(v)} não é do tipo ${aceitos.join("|")}`);
      }
    }
  }
  for (const [k, sub] of Object.entries(e.properties ?? {})) erros.push(...problemas(`${nome}.${k}`, sub));
  if (e.items) erros.push(...problemas(`${nome}[]`, e.items));
  return erros;
}

describe("esquemas das ferramentas aceitos pela API", () => {
  it("nenhum enum incompatível com o tipo declarado", () => {
    const erros = DEFINICOES_FERRAMENTAS.flatMap((f) => problemas(f.name, f.input_schema as Esquema));
    expect(erros).toEqual([]);
  });

  it("toda propriedade tem tipo e todas são obrigatórias (modo strict)", () => {
    for (const f of DEFINICOES_FERRAMENTAS) {
      const s = f.input_schema as Esquema & { required?: string[] };
      for (const [k, p] of Object.entries(s.properties ?? {})) {
        expect(p.type, `${f.name}.${k}`).toBeDefined();
        expect(s.required ?? [], `${f.name}.${k} em required`).toContain(k);
      }
    }
  });
});
