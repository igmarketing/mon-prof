import type { Metadata } from "next";
import { Lexend } from "next/font/google";
import "./globals.css";

// Police auto-hébergée par Next.js (téléchargée au moment de la compilation).
const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "Mon Prof",
  description: "Professeur virtuel pour le primaire au Québec, adapté au TDAH.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr-CA" className={`${lexend.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
