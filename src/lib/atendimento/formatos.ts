export function formatarPreco(tipo: string, centavos: number | null): string {
  if (tipo === "sob_orcamento" || centavos === null) return "sob orçamento";
  const valor = (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return tipo === "a_partir_de" ? `a partir de ${valor}` : valor;
}

function dataDoPostgres(texto: string): Date {
  let iso = texto.replace(/"/g, "").trim().replace(" ", "T");
  if (/[+-]\d{2}$/.test(iso)) iso += ":00"; // "+00" -> "+00:00"
  return new Date(iso);
}

/** '["2027-01-10 13:00:00+00","2027-01-10 14:00:00+00")' -> datas */
export function lerPeriodo(periodo: string): { inicio: Date; fim: Date } {
  const [a, b] = periodo.replace(/^[[(]|[\])]$/g, "").split(",");
  return { inicio: dataDoPostgres(a), fim: dataDoPostgres(b) };
}

export function periodoTexto(inicio: Date, fim: Date): string {
  return `[${inicio.toISOString()},${fim.toISOString()})`;
}

/** WhatsApp para avisos: só dígitos; brasileiro sem DDI (10 ou 11 números) ganha o 55. Curto demais = vazio. */
export function numeroDeAviso(bruto: string | null | undefined): string {
  const d = (bruto ?? "").replace(/\D/g, "");
  if (d.length < 10 || d.length > 15) return "";
  return d.length <= 11 ? `55${d}` : d;
}
