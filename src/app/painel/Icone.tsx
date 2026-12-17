/** Ícones de traço do menu do painel (24×24, sem biblioteca). */
const CAMINHOS = {
  inicio: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
  alertas: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0",
  conversas: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  agenda: "M3 6h18v15H3z M3 10h18 M8 3v4 M16 3v4",
  quartos: "M3 19V6 M3 14h18v5 M21 14v-3a3 3 0 0 0-3-3h-7v6 M7 11.5h.01",
  mesas: "M3 9h18 M5 9v11 M19 9v11 M8 4v5 M12 4v5 M16 4v5",
  reservas: "M3 6h18v15H3z M3 10h18 M8 3v4 M16 3v4 M8 15l2.5 2.5L16 13",
  relatorio: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  servicos: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M7.5 7.5h.01",
  profissionais: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8",
  fluxo: "M6 3v12 M15 6a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M3 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M18 9a9 9 0 0 1-9 9",
  ia: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z M19 16v5 M16.5 18.5h5",
  simulador: "M9 3h6 M10 3v6L4 20h16L14 9V3",
  conexoes: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  empresa: "M4 21V3h11v18 M15 9h5v12 M2 21h20 M8 7h3 M8 11h3 M8 15h3",
  usuarios: "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M4.5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M20 8v6 M23 11h-6",
  assinatura: "M2 5h20v14H2z M2 10h20 M6 15h4",
  ajuda: "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0 M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01",
  equipe: "M2 4h20v13H2z M8 21h8 M12 17v4",
  sair: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9",
  recolher: "M3 3h18v18H3z M9 3v18 M16 9l-3 3 3 3",
  expandir: "M3 3h18v18H3z M9 3v18 M13 9l3 3-3 3",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  fechar: "M6 6l12 12 M18 6 6 18",
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

export function Icone({ nome, tamanho = 18 }: { nome: NomeIcone; tamanho?: number }) {
  return (
    <svg
      className="icone"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}
