import { FormEntrar } from "./Form";

const AVISOS: Record<string, string> = {
  confirmar: "Não deu para entrar direto pelo link (talvez ele tenha sido aberto em outro aparelho ou navegador). Se o e-mail já foi confirmado, é só entrar com a sua senha.",
};

export default async function Entrar({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  return <FormEntrar aviso={aviso ? AVISOS[aviso] : undefined} />;
}
