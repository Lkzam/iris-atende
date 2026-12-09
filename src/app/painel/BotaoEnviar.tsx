"use client";
import { useFormStatus } from "react-dom";

/** Botão de formulário que trava enquanto a ação roda: evita clique duplo (ex.: duas conexões na Evolution). */
export function BotaoEnviar({ children, pendente, className }: { children: React.ReactNode; pendente: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? pendente : children}
    </button>
  );
}
