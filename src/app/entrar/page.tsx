import { FormEntrar } from "./Form";

const AVISOS: Record<string, string> = {
  link: "O link não vale mais (ele expira e só pode ser usado uma vez). Peça um novo em \"Esqueci minha senha\".",
  confirmar: "Não deu para entrar direto pelo link (talvez ele tenha sido aberto em outro aparelho ou navegador). Se o e-mail já foi confirmado, é só entrar com a sua senha.",
};

export default async function Entrar({ searchParams }: { searchParams: Promise<{ aviso?: string; modo?: string }> }) {
  const { aviso, modo } = await searchParams;
  return <FormEntrar aviso={aviso ? AVISOS[aviso] : undefined} criar={modo === "criar"} />;
}
