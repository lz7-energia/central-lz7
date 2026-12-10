import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Central LZ7", template: "%s · Central LZ7" },
  description: "Central empresarial interna da LZ7 Energia",
  robots: { index: false, follow: false },
  icons: { apple: "/icone-192.png" },
  appleWebApp: { capable: true, title: "Central LZ7", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#124735" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <script src="/erros.js?v=2" defer />
      </body>
    </html>
  );
}
