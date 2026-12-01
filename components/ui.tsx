"use client";
// Glowleaf Connect component kit: small, reusable, accessible primitives.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

// ------------------------------------------------------------------ data helpers

export async function getJson<T = any>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const text = await r.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Unexpected response (${r.status})`);
  }
}

/** Fetch JSON with loading/error state and optional polling. */
export function useFetch<T>(url: string | null, intervalMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!url);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!url) return;
    try {
      const j = await getJson<T>(url);
      if (!alive.current) return;
      setData(j);
      setError(null);
    } catch (e) {
      if (alive.current) setError((e as Error).message || "Could not load");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    alive.current = true;
    setLoading(!!url);
    setData(null);
    load();
    if (!intervalMs || !url) return () => void (alive.current = false);
    const t = setInterval(load, intervalMs);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [url, intervalMs, load]);
  return { data, error, loading, reload: load };
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// ------------------------------------------------------------------ formatting

export function inr(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "–";
  return "₹" + Math.round(Number(n)).toLocaleString("en-IN");
}
export function inrCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "–";
  const v = Number(n);
  if (v >= 100000) return `₹${(v / 100000).toFixed(v % 100000 === 0 ? 0 : 1)}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  return inr(v);
}
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "–";
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 0) return "scheduled";
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export function duration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "–";
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}
export function when(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
export function timeOnly(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ------------------------------------------------------------------ status

export const STATE_STYLE: Record<string, { label: string; cls: string; dot: string }> = {
  PENDING: { label: "Pending", cls: "bg-slate-50 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
  INVITED: { label: "Invited", cls: "bg-sky-50 text-sky-800 ring-sky-200", dot: "bg-sky-500" },
  NEGOTIATING: { label: "Negotiating", cls: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  CLARIFYING: { label: "Clarifying", cls: "bg-violet-50 text-violet-800 ring-violet-200", dot: "bg-violet-500" },
  CONFIRMED: { label: "Confirmed", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
  DECLINED: { label: "Declined", cls: "bg-rose-50 text-rose-800 ring-rose-200", dot: "bg-rose-500" },
  NO_RESPONSE: { label: "No response", cls: "bg-zinc-100 text-zinc-700 ring-zinc-200", dot: "bg-zinc-400" },
  ESCALATED: { label: "Needs you", cls: "bg-orange-50 text-orange-800 ring-orange-200", dot: "bg-orange-500" },
  UNMATCHED: { label: "Unmatched", cls: "bg-zinc-100 text-zinc-700 ring-zinc-200", dot: "bg-zinc-400" },
};

export function StateChip({ state, size = "sm" }: { state: string; size?: "sm" | "md" }) {
  const s = STATE_STYLE[state] ?? STATE_STYLE.PENDING;
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset", size === "sm" ? "px-2 py-0.5 text-[11.5px]" : "px-2.5 py-1 text-xs", s.cls)}>
      <span aria-hidden className={cx("h-1.5 w-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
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

export const DECLINE_LABEL: Record<string, string> = {
  CREATOR_DECLINED: "Said no",
  ABOVE_MAX: "Wanted more than approved",
  UNCLEAR_TWICE: "Unclear twice",
  ROUND_LIMIT: "Round limit",
  OPTED_OUT: "Asked not to be emailed",
};

export const TOPIC_LABEL: Record<string, string> = {
  EXCLUSIVITY: "Exclusivity",
  USAGE_RIGHTS_ADS: "Content reuse in ads",
  EXTRA_DELIVERABLES: "Extra deliverables",
  TIMELINE_CHANGE: "Timeline change",
  PAYMENT_TERMS: "Payment terms",
  BARTER_OR_PRODUCT_ONLY: "Barter / product only",
  LEGAL_OR_CONTRACT: "Contract / legal",
  OTHER_NOT_IN_BRIEF: "Outside the brief",
  FEE_GUARD: "Fee guard",
};

// ------------------------------------------------------------------ primitives

type Tone = "neutral" | "leaf" | "amber" | "rose" | "sky" | "violet" | "orange";
const TONE: Record<Tone, string> = {
  neutral: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  leaf: "bg-leaf-50 text-leaf-700 ring-leaf-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  rose: "bg-rose-50 text-rose-800 ring-rose-200",
  sky: "bg-sky-50 text-sky-800 ring-sky-200",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
  orange: "bg-orange-50 text-orange-800 ring-orange-200",
};
export function Badge({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: Tone; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONE[tone], className)}>{children}</span>;
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "onDark";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-leaf-800 text-white shadow-sm hover:bg-leaf-700 disabled:bg-zinc-300 disabled:text-white",
  secondary: "bg-surface text-ink ring-1 ring-inset ring-line-strong shadow-sm hover:bg-surface-2 disabled:text-subtle",
  ghost: "text-ink-2 hover:bg-zinc-100 disabled:text-subtle",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
  onDark: "bg-white/10 text-white ring-1 ring-inset ring-white/25 hover:bg-white/20",
};
const SIZE = { sm: "h-8 px-3 text-[13px] gap-1.5", md: "h-9 px-3.5 text-sm gap-2", lg: "h-11 px-5 text-[15px] gap-2" };

export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: keyof typeof SIZE }) {
  return (
    <button {...rest} className={cx("inline-flex items-center justify-center rounded-lg font-medium transition-colors disabled:cursor-not-allowed", BTN[variant], SIZE[size], className)}>
      {children}
    </button>
  );
}
export function ButtonLink({ href, variant = "secondary", size = "md", className, children }: { href: string; variant?: BtnVariant; size?: keyof typeof SIZE; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cx("inline-flex items-center justify-center rounded-lg font-medium transition-colors", BTN[variant], SIZE[size], className)}>
      {children}
    </Link>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className,
  flush,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={cx("rounded-xl border border-line bg-surface shadow-[var(--shadow-sm)]", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title && <h2 className="text-[14px] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[12.5px] text-muted">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={flush ? "" : cx("px-5 pb-5", !(title || action) && "pt-5")}>{children}</div>
    </section>
  );
}

export function Kpi({ label, value, hint, icon, tone = "neutral" }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode; tone?: "neutral" | "leaf" | "orange" }) {
  const ring = tone === "leaf" ? "bg-leaf-50 text-leaf-700" : tone === "orange" ? "bg-orange-50 text-orange-700" : "bg-zinc-100 text-ink-2";
  return (
    <div className="rounded-xl border border-line bg-surface p-4 shadow-[var(--shadow-sm)]">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        {icon && <span className={cx("grid h-7 w-7 place-items-center rounded-lg", ring)}>{icon}</span>}
      </div>
      <div className="num mt-2 text-[26px] font-semibold leading-none tracking-tight text-ink">{value}</div>
      {hint && <div className="mt-1.5 text-[12px] text-muted">{hint}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg bg-surface-2 px-3 py-2.5 ring-1 ring-inset ring-line">
      <div className="text-[11.5px] text-muted">{label}</div>
      <div className="num text-[17px] font-semibold text-ink">{value}</div>
      {hint && <div className="text-[11px] text-subtle">{hint}</div>}
    </div>
  );
}

export function Progress({ value, max = 100, tone = "leaf", label }: { value: number; max?: number; tone?: "leaf" | "amber" | "orange"; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  const bar = tone === "amber" ? "bg-amber-500" : tone === "orange" ? "bg-orange-500" : "bg-leaf-600";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx("h-full rounded-full transition-all duration-500", bar)} style={{ width: `${pct}%` }} />
    </div>
  );
}

const AVATAR_TONES = ["bg-leaf-100 text-leaf-800", "bg-amber-100 text-amber-900", "bg-sky-100 text-sky-900", "bg-rose-100 text-rose-900", "bg-violet-100 text-violet-900", "bg-orange-100 text-orange-900"];
export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  let h = 0;
  for (const ch of name || "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span aria-hidden className={cx("inline-grid shrink-0 place-items-center rounded-full font-semibold", AVATAR_TONES[h % AVATAR_TONES.length])} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("shimmer rounded-md", className)} />;
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-leaf-50 text-leaf-700 ring-1 ring-leaf-100">{icon}</div>}
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {body && <p className="mt-1 max-w-md text-[13px] text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">We couldn’t load this.</p>
        <p className="text-rose-800">{message ?? "Check your connection and try again."} Nothing was changed.</p>
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </Button>
      )}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-zinc-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx("rounded-md px-3 py-1.5 text-[13px] font-medium transition", value === o.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12px] font-medium text-muted">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
