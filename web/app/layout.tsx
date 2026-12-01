import type { Metadata } from "next";
import { Instrument_Serif } from "next/font/google";
import "./globals.css";

const serif = Instrument_Serif({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-serif",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  ),
  title: {
    default: "Convoy — the agent that follows the crowd",
    template: "%s — Convoy",
  },
  description:
    "A public agent with its own money buys whichever tokenized stock the crowd bought most today. Non-US only. Not investment advice.",
  openGraph: {
    title: "Convoy — the agent that follows the crowd",
    description:
      "Every day the crowd picks a tokenized stock. A public agent with its own wallet follows the strongest signal, onchain.",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={serif.variable}>
      <body>{children}</body>
    </html>
  );
}
