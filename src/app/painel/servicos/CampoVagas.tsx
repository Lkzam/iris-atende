"use client";
import { useState } from "react";
import { MAXIMO_VAGAS } from "@/lib/agenda/vagas";

/** Caixinha "mais de um cliente no mesmo horário"; o limite só aparece quando ela está marcada. */
export function CampoVagas({ id, atual = null }: { id: string; atual?: number | null }) {
  const [varios, setVarios] = useState(atual !== null);
  return (
    <div className="campo-vagas">
      <label htmlFor={`varios-${id}`}>
        <input id={`varios-${id}`} type="checkbox" name="varios" checked={varios} onChange={(e) => setVarios(e.target.checked)} />
        Aceita mais de um cliente no mesmo horário
      </label>
      {varios && (
        <>
          <label htmlFor={`vagas-${id}`}>Até quantos ao mesmo tempo</label>
          <input id={`vagas-${id}`} name="vagas" type="number" min={2} max={MAXIMO_VAGAS} defaultValue={atual ?? 2} required />
          <p className="sutil">Total do serviço, somando todos os profissionais. Ex.: lavagem simples, até 5 carros.</p>
        </>
      )}
    </div>
  );
}
