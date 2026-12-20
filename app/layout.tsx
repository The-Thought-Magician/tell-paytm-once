import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Hind } from "next/font/google";
import "./globals.css";

const anek = Anek_Devanagari({
  subsets: ["devanagari", "latin"],
  axes: ["wdth"],
  variable: "--font-anek",
  display: "swap",
});

const hind = Hind({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-hind",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tell Paytm once",
  description: "Hackathon prototype, not a Paytm product. Made-up data, nothing is sent.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${hind.variable} ${anek.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
