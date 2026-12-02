import type { Metadata } from "next";
import { Andika, Lexend } from "next/font/google";
import "./globals.css";

// Police auto-hébergée par Next.js (téléchargée au moment de la compilation).
const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin", "latin-ext"],
});

// Andika : textes de lecture et exercices de français (docs/design-ui.md).
const andika = Andika({
  variable: "--font-andika",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
});

export const metadata: Metadata = {
  title: "Mon Prof",
  description: "Professeur virtuel pour le primaire au Québec, adapté au TDAH.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr-CA" className={`${lexend.variable} ${andika.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
