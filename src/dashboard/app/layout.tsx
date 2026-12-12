import type { ReactNode } from "react";
import { DM_Mono, Lexend } from "next/font/google";
import "./globals.css";

// Lexend everywhere (user, 2026-12-12, matched from their sample): one family for headings, data and text;
// latin-ext carries the Romanian ă, â, î, ș, ț. DM Mono only for source tags.
const lexend = Lexend({ subsets: ["latin", "latin-ext"], weight: ["300", "400", "500", "600", "700"], variable: "--font-text", display: "swap" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata = {
  title: "Lift Lab: campaign lift for record labels",
  description: "See how much of a TikTok campaign turned into real streams in Romania, and where to put the next euro.",
  icons: { icon: "/favicon.svg" },
};

export const viewport = { themeColor: "#d9c9bd" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-radius="soft" data-buttons="solid" className={`${lexend.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
