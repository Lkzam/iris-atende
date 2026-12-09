import Link from "next/link";
import { env } from "@/lib/env";
import { Marca } from "@/app/Marca";

export const ATUALIZADO_EM = "9 de dezembro de 2026";

/** Quem responde pelo serviço e o e-mail de contato, vindos de LEGAL_RESPONSAVEL e LEGAL_EMAIL. */
export function contatoLegal() {
  const responsavel = env("LEGAL_RESPONSAVEL").trim();
  const email = env("LEGAL_EMAIL").trim();
  return {
    responsavel: responsavel || "equipe do Iris Atende",
    email: email ? <a href={`mailto:${email}`}>{email}</a> : <>o contato informado no painel</>,
  };
}

export function Rodape() {
  return (
    <footer className="rodape-publico sutil">
      <Link href="/privacidade">Política de privacidade</Link>
      <span aria-hidden> · </span>
      <Link href="/termos">Termos de uso</Link>
    </footer>
  );
}

/** Moldura das páginas públicas de texto (privacidade, termos). */
export function Documento({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="publico">
      <header className="publico-topo">
        <Link href="/" aria-label="Iris Atende, página inicial">
          <Marca />
        </Link>
        <Link href="/entrar">Entrar</Link>
      </header>
      <main className="documento">
        <h1>{titulo}</h1>
        <p className="sutil">Última atualização: {ATUALIZADO_EM}</p>
        {children}
      </main>
      <Rodape />
    </div>
  );
}
