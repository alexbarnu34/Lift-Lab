import type { ReactNode } from "react";
import { DM_Mono, Funnel_Display, Funnel_Sans } from "next/font/google";
import "./globals.css";

// Type pairing dealt by the design skill for a software product: Funnel Display / Funnel Sans + DM Mono.
const display = Funnel_Display({ subsets: ["latin", "latin-ext"], variable: "--font-display", display: "swap" });
const text = Funnel_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-text", display: "swap" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata = {
  title: "Lift Lab: campaign lift for record labels",
  description: "See how much of a TikTok campaign turned into real streams in Romania, and where to put the next euro.",
  icons: { icon: "/favicon.svg" },
};

export const viewport = { themeColor: "#ece6dc" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-radius="soft" data-buttons="solid" className={`${display.variable} ${text.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
