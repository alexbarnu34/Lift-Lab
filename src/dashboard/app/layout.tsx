import type { ReactNode } from "react";
import { DM_Mono, Roboto } from "next/font/google";
import "./globals.css";

// Roboto everywhere (user, 2026-12-12): one family for headings, data and text; DM Mono only for source tags.
const roboto = Roboto({ subsets: ["latin", "latin-ext"], weight: ["300", "400", "500", "700"], variable: "--font-text", display: "swap" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata = {
  title: "Lift Lab: campaign lift for record labels",
  description: "See how much of a TikTok campaign turned into real streams in Romania, and where to put the next euro.",
  icons: { icon: "/favicon.svg" },
};

export const viewport = { themeColor: "#d9c9bd" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-radius="soft" data-buttons="solid" className={`${roboto.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
