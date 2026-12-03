import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Iris Atende",
  description: "Atendimento e agendamento automático pelo WhatsApp",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
