"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, FlaskConical, LayoutDashboard, Mail, Megaphone, Menu, Plus, Users, X } from "lucide-react";
import { ButtonLink, cx, useFetch } from "./ui";
import type { Health } from "./types";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard, match: (p: string) => p === "/" },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone, match: (p: string) => p.startsWith("/campaigns") },
  { href: "/creators", label: "Creators", icon: Users, match: (p: string) => p.startsWith("/creators") },
  { href: "/outbox", label: "Messages", icon: Mail, match: (p: string) => p.startsWith("/outbox") },
  { href: "/simulate", label: "Simulator", icon: FlaskConical, match: (p: string) => p.startsWith("/simulate") },
  { href: "/how-it-works", label: "How it works", icon: BookOpen, match: (p: string) => p.startsWith("/how-it-works") },
];

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2">
      <span aria-hidden className="relative grid h-8 w-8 place-items-center rounded-[10px] bg-leaf-800 shadow-sm">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none">
          <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#c9e6d6" />
          <path d="M5 19 13 11" stroke="#0e3b2c" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className="block text-[14.5px] font-semibold tracking-tight text-ink">Glowleaf Connect</span>
        <span className="block text-[11px] text-subtle">Creator deal desk</span>
      </span>
    </Link>
  );
}

function SystemStatus() {
  const { data } = useFetch<Health>("/api/health", 60_000);
  const items = [
    { label: "Email", value: data ? (data.email_mode === "live" ? "Live (Gmail)" : "Log only") : "…", ok: data?.email_mode === "live" },
    { label: "AI", value: data ? (data.ai === "on" ? "Gemini on" : "Rules only") : "…", ok: data?.ai === "on" },
    { label: "Database", value: data ? (data.db === "postgres" ? "Postgres" : "Local") : "…", ok: data?.db === "postgres" },
  ];
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-3">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">System</div>
      <ul className="space-y-1.5">
        {items.map((i) => (
          <li key={i.label} className="flex items-center justify-between text-[12px]">
            <span className="text-muted">{i.label}</span>
            <span className="flex items-center gap-1.5 font-medium text-ink-2">
              <span className={cx("h-1.5 w-1.5 rounded-full", i.ok ? "bg-emerald-500" : "bg-amber-400")} />
              {i.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname() ?? "/";
  return (
    <nav aria-label="Main" className="space-y-0.5">
      {NAV.map((n) => {
        const active = n.match(path);
        const Icon = n.icon;
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors",
              active ? "bg-leaf-50 text-leaf-800 ring-1 ring-inset ring-leaf-100" : "text-ink-2 hover:bg-zinc-100",
            )}
          >
            <Icon className={cx("h-4 w-4", active ? "text-leaf-700" : "text-subtle")} />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 border-r border-line bg-surface px-3 py-4 lg:flex">
        <Logo />
        <ButtonLink href="/campaigns/new" variant="primary" className="mx-1">
          <Plus className="h-4 w-4" /> New campaign
        </ButtonLink>
        <NavList />
        <div className="mt-auto space-y-3 px-1">
          <SystemStatus />
          <div className="flex items-center gap-2.5 rounded-xl px-1">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-dew text-[12px] font-semibold text-clay">GS</span>
            <div className="leading-tight">
              <div className="text-[12.5px] font-semibold text-ink">Glowleaf Skincare</div>
              <div className="text-[11px] text-subtle">Mumbai · Brand team</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <button aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-zinc-100">
          <Menu className="h-5 w-5" />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div className="slide-in absolute right-0 top-0 flex h-full w-72 flex-col gap-5 bg-surface p-4 shadow-[var(--shadow-lg)]">
            <div className="flex items-center justify-between">
              <Logo />
              <button aria-label="Close menu" onClick={() => setOpen(false)} className="rounded-lg p-2 hover:bg-zinc-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ButtonLink href="/campaigns/new" variant="primary">
              <Plus className="h-4 w-4" /> New campaign
            </ButtonLink>
            <NavList onNavigate={() => setOpen(false)} />
            <div className="mt-auto">
              <SystemStatus />
            </div>
          </div>
        </div>
      )}

      <main className="min-w-0">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
