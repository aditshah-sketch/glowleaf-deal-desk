"use client";
import { useEffect, useState } from "react";

export const STATE_STYLE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Pending", cls: "bg-slate-100 text-slate-700 ring-slate-200" },
  INVITED: { label: "Invited", cls: "bg-sky-50 text-sky-800 ring-sky-200" },
  NEGOTIATING: { label: "Negotiating", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  CLARIFYING: { label: "Clarifying", cls: "bg-violet-50 text-violet-800 ring-violet-200" },
  CONFIRMED: { label: "Confirmed", cls: "bg-emerald-50 text-emerald-800 ring-emerald-300" },
  DECLINED: { label: "Declined", cls: "bg-rose-50 text-rose-800 ring-rose-200" },
  NO_RESPONSE: { label: "No response", cls: "bg-zinc-100 text-zinc-700 ring-zinc-300" },
  ESCALATED: { label: "Needs you", cls: "bg-orange-50 text-orange-800 ring-orange-300" },
  UNMATCHED: { label: "Unmatched", cls: "bg-zinc-100 text-zinc-700 ring-zinc-300" },
};

export function StateChip({ state }: { state: string }) {
  const s = STATE_STYLE[state] ?? { label: state, cls: "bg-slate-100 text-slate-700 ring-slate-200" };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${s.cls}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {s.label}
    </span>
  );
}

export function inr(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "–";
  return "₹" + Math.round(Number(n)).toLocaleString("en-IN");
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "–";
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 0) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function duration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "–";
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function Card({ title, children, className = "", action }: { title?: React.ReactNode; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-line bg-white p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg bg-soft px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className="num text-lg font-semibold text-ink">{value}</div>
      {hint && <div className="text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

export const RULE_TEXT: Record<string, string> = {
  B1: "Invited at the standard fee",
  R0: "Reply after close: logged only",
  R1: "Opted out: never emailed again",
  R2: "Outside the brief: manager decides",
  R3: "Unclear: asked once to clarify",
  R4: "Unclear twice: treated as no",
  R5: "Creator declined",
  R6: "Clear yes to the offer",
  R7: "Asked at or below offer: agreed",
  R8: "Within approved range: agreed",
  R9: "Save money: one in-between counter",
  R10: "Above limit: approved fee offered once",
  R11: "Still above limit: polite no",
  R12: "Round limit reached",
  R13: "One reminder sent",
  R14: "No reply after reminder",
  R15: "Two-hour window closed",
  GUARD: "Fee guard: manager decides",
};

export async function getJson<T = any>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  return (await r.json()) as T;
}
