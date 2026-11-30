import type { Metadata } from "next";
import { RouteChrome } from "./components/app-shell/route-chrome";
import "./globals.css";
// Nonce-bearing Next scripts must be rendered per request, never prerendered.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  // Link previews (WhatsApp, X, Telegram) must fetch the image from the public domain;
  // per-deployment URLs sit behind Vercel login and return 302.
  metadataBase: new URL("https://cleared-ecru.vercel.app"),
  title: "Cleared | Stablecoin invoices with contract-enforced payees",
  description:
    "For DAOs and web3 teams paying contractors in stablecoins. Your AI agent reads and pays the invoice; the contract refuses any address that isn't the verified one.",
  icons: { icon: "/favicon.svg", apple: "/apple-touch-icon.png" },
  openGraph: {
    title: "Let your agent pay. Keep the last word.",
    description:
      "For DAOs and web3 teams paying contractors in stablecoins. Your AI agent reads and pays the invoice; the contract refuses any address that isn't the verified one.",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: "Cleared. Let your agent pay. Keep the last word.",
      },
    ],
    type: "website",
    url: "/",
    siteName: "Cleared",
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <RouteChrome>{children}</RouteChrome>
      </body>
    </html>
  );
}
