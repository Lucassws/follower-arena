import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Follower Arena", template: "%s · Follower Arena" },
  description: "Painel administrativo do Follower Arena",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0b12",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      {/* Extensões do navegador (ex.: ColorZilla) injetam atributos no <body>; não é erro do painel */}
      <body className="min-h-dvh font-sans antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
