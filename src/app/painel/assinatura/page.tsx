import { TelaAssinatura } from "./Tela";

export default async function Assinatura({ searchParams }: { searchParams: Promise<{ conferido?: string; criada?: string; cancelada?: string }> }) {
  const { conferido, criada, cancelada } = await searchParams;
  return (
    <>
      <div className="cabecalho">
        <h1>Assinatura</h1>
      </div>
      <TelaAssinatura conferido={conferido} criada={criada === "1"} cancelada={cancelada} />
    </>
  );
}
