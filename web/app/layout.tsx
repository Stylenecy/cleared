import type { Metadata } from "next";
import { RouteChrome } from "./components/app-shell/route-chrome";
import "./globals.css";
// Nonce-bearing Next scripts must be rendered per request, never prerendered.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  // Link previews (WhatsApp, X, Telegram) must fetch the image from the public domain;
  // per-deployment URLs sit behind Vercel login and return 302.
  metadataBase: new URL("https://cleared-ecru.vercel.app"),
  title: "Cleared | Our AI pays our contractors. Here is its private key.",
  description:
    "Accounts payable for DAOs on Aevum. The treasury approves the bills once; Clerk, our AI agent, pays each on its due date; the contract refuses anything else. The agent key is public. The worst you can do with it is pay our bills on time.",
  icons: { icon: "/favicon.svg", apple: "/apple-touch-icon.png" },
  openGraph: {
    title: "Our AI pays our contractors. Here is its private key.",
    description: "The worst you can do with it is pay our bills on time. Accounts payable for DAOs on Aevum.",
    images: [
      {
        url: "/og.jpg",
        width: 1200,
        height: 630,
        alt: "Cleared. Our AI pays our contractors. Here is its private key.",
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
