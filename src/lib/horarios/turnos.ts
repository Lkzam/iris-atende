// Horários da semana em "turnos" escolhidos em listas (sem texto livre): cada dia tem até TURNOS faixas de/até.
// Campos do formulário: dia_<1-7>_<turno>_de e dia_<1-7>_<turno>_ate, valores "HH:MM". Turno sem os dois = não existe.

export const TURNOS = 2;

/** "00:00", "00:15", ... "23:45", mais os horários já salvos fora dessa grade (para não sumirem ao salvar). */
export function opcoesDeHora(extras: string[] = [], passoMin = 15): string[] {
  const lista = new Set<string>();
  for (let m = 0; m < 24 * 60; m += passoMin) {
    lista.add(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  for (const e of extras) if (/^\d{2}:\d{2}$/.test(e)) lista.add(e);
  return [...lista].sort();
}

export interface Faixa {
  inicio: string;
  fim: string;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Lê os turnos do formulário. Dia sem turno = fechado. Turno pela metade ou com fim antes do início vira erro. */
export function turnosDoFormulario(form: { get(nome: string): unknown }): { porDia: Map<number, Faixa[]>; diasComErro: number[] } {
  const porDia = new Map<number, Faixa[]>();
  const diasComErro: number[] = [];
  for (let dia = 1; dia <= 7; dia++) {
    const faixas: Faixa[] = [];
    for (let t = 0; t < TURNOS; t++) {
      const de = String(form.get(`dia_${dia}_${t}_de`) ?? "");
      const ate = String(form.get(`dia_${dia}_${t}_ate`) ?? "");
      if (!de && !ate) continue;
      if (!HORA.test(de) || !HORA.test(ate) || ate < de) {
        diasComErro.push(dia);
        continue;
      }
      faixas.push({ inicio: de, fim: ate });
    }
    faixas.sort((a, b) => a.inicio.localeCompare(b.inicio));
    if (faixas.some((f, i) => i > 0 && f.inicio <= faixas[i - 1].fim)) diasComErro.push(dia);
    porDia.set(dia, faixas);
  }
  return { porDia, diasComErro: [...new Set(diasComErro)] };
}
