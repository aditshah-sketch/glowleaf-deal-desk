import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Glowleaf Deal Desk",
  description: "Upload once. Hear back once. Creator outreach and fee negotiation inside approved limits.",
};

const NAV = [
  { href: "/", label: "Deal Desk" },
  { href: "/simulate", label: "Simulator" },
  { href: "/outbox", label: "Outbox" },
  { href: "/how-it-works", label: "How it works" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-line bg-white/90 backdrop-blur sticky top-0 z-30">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2 font-semibold text-leaf shrink-0">
              <span aria-hidden className="inline-block h-6 w-6 rounded-full bg-leaf relative">
                <span className="absolute inset-1 rounded-full rounded-tr-none bg-mint" />
              </span>
              Glowleaf Deal Desk
            </Link>
            <nav aria-label="Main" className="flex gap-1 overflow-x-auto text-sm">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="px-3 py-1.5 rounded-md text-muted hover:text-ink hover:bg-soft whitespace-nowrap">
                  {n.label}
                </Link>
              ))}
            </nav>
            <span className="ml-auto hidden md:block text-xs text-muted">Upload once. Hear back once.</span>
          </div>
        </header>
        <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6">{children}</main>
        <footer className="border-t border-line text-xs text-muted">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-wrap gap-x-4 gap-y-1">
            <span>Glowleaf Deal Desk</span>
            <a className="underline" href="/api/health">API health</a>
            <a className="underline" href="/api/template">Roster template</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
