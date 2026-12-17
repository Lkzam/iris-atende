import { redirect } from "next/navigation";

// O mapa do atendimento saiu (12/2026): Pix foi para Dados da empresa e o lembrete para Comportamento da IA.
export default function MapaAntigo() {
  redirect("/painel/ia");
}
