import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

// Figtree: humanista e legível em tela pequena; sai do visual "padrão" do sistema.
const fonte = Figtree({ subsets: ["latin"], variable: "--fonte-texto", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Iris Atende", template: "%s · Iris Atende" },
  description: "Atendimento e agendamento automático pelo WhatsApp",
};

// viewport-fit=cover: no iPhone, a barra de baixo do painel usa env(safe-area-inset-bottom) para não ficar sob a barra do sistema.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#161a1d",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={fonte.variable}>
      <body>{children}</body>
    </html>
  );
}
