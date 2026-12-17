import { TelaAssinatura } from "./Tela";
import { exigirEmpresa } from "@/lib/supabase/servidor";
import { podeAbrir } from "@/lib/acesso";

export default async function Assinatura({ searchParams }: { searchParams: Promise<{ conferido?: string; criada?: string; cancelada?: string; plano?: string }> }) {
  const { conferido, criada, cancelada, plano } = await searchParams;
  // Sem redirecionar: com a conta bloqueada o layout já mostra esta tela em qualquer página.
  const s = await exigirEmpresa();
  if (!podeAbrir(s, "/painel/assinatura")) {
    return (
      <div className="cabecalho">
        <h1>Assinatura</h1>
        <p className="sutil">Você não tem acesso a esta tela. Fale com o dono da conta.</p>
      </div>
    );
  }
  return (
    <>
      <div className="cabecalho">
        <h1>Assinatura</h1>
      </div>
      <TelaAssinatura conferido={conferido} criada={criada === "1"} cancelada={cancelada} plano={plano} />
    </>
  );
}
