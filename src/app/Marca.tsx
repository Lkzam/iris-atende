/** Logo: uma íris estilizada (três pétalas) + o nome. Sem imagem externa. */
export function Marca({ tamanho = 22 }: { tamanho?: number }) {
  return (
    <span className="marca">
      <svg width={tamanho} height={tamanho} viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 3c3.6 3.4 4.6 8.4 0 13-4.6-4.6-3.6-9.6 0-13Z" fill="var(--marca-petala, var(--acao))" />
        <path d="M4.5 21.5c2.2-4.6 6.9-6.9 11.5-5.5-1.9 4.8-6.6 7.3-11.5 5.5Z" fill="var(--marca-petala, var(--acao))" opacity=".72" />
        <path d="M27.5 21.5c-2.2-4.6-6.9-6.9-11.5-5.5 1.9 4.8 6.6 7.3 11.5 5.5Z" fill="var(--marca-petala, var(--acao))" opacity=".72" />
        <path d="M16 16v13" stroke="var(--marca-caule, var(--silver))" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      Iris Atende
    </span>
  );
}
