import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "Lift Lab", description: "How much of the TikTok spend turned into streams" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
