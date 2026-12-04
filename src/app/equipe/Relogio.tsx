"use client";
import { useEffect, useState } from "react";

/** Relógio da tela da equipe (no fuso da empresa) + botão de tela cheia. */
export function Relogio({ fuso }: { fuso: string }) {
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    const tique = () => setAgora(new Date());
    tique();
    const t = setInterval(tique, 1000);
    return () => clearInterval(t);
  }, []);
  const texto = agora
    ? agora.toLocaleTimeString("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" })
    : "--:--";
  return (
    <div className="relogio">
      <span className="hora" aria-label="Hora atual">
        {texto}
      </span>
      <button
        type="button"
        className="secundario"
        onClick={() => {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen?.();
        }}
      >
        Tela cheia
      </button>
    </div>
  );
}
