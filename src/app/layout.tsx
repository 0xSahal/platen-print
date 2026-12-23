import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, League_Spartan } from "next/font/google";
import { siteUrl } from "@/server/http";
import "./globals.css";

const display = League_Spartan({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const text = Atkinson_Hyperlegible_Next({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap", adjustFontFallback: false });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Platen: custom print, priced and proofed online", template: "%s | Platen" },
  description: "Labels, race numbers, MTB boards, stamps, trophies and laser-cut work. Get an instant price, design in your browser and approve a proof before anything is printed.",
  openGraph: { siteName: "Platen", type: "website" },
};
export const viewport: Viewport = { themeColor: "#eceff0" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
