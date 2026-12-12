"use client";

import { useRouter } from "next/navigation";

/** Campo de data que já abre o dia escolhido (para não ter de clicar "Próximo" várias vezes). */
export function IrParaData({ parametro, valor }: { parametro: string; valor: string }) {
  const router = useRouter();
  return (
    <label className="ir-para-data">
      <span className="sutil">Ir para</span>
      <input
        type="date"
        key={valor}
        defaultValue={valor}
        aria-label="Escolher data"
        onChange={(e) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) router.push(`?${parametro}=${e.target.value}`);
        }}
      />
    </label>
  );
}
