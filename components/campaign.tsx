"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Inbox,
  IndianRupee,
  Mail,
  MessageSquareReply,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Card,
  DECLINE_LABEL,
  EmptyState,
  Kpi,
  Progress,
  RULE_TEXT,
  Stat,
  StateChip,
  TOPIC_LABEL,
  ago,
  cx,
  duration,
  inr,
  timeOnly,
  useNow,
  when,
} from "./ui";
import { KEEN_SECONDS, TERMINAL, type BatchData, type Decision, type Invite, type Msg } from "./types";

export function campaignName(d: BatchData): string {
  return d.invites[0]?.campaign ?? "Campaign";
}

// ------------------------------------------------------------------ header + clock

export function RunHeader({ data, actions }: { data: BatchData; actions?: React.ReactNode }) {
  const now = useNow(1000);
  const b = data.batch;
  const done = b.status === "DONE";
  const left = Math.max(0, new Date(b.deadline_at).getTime() - now);
  const total = Math.max(1, new Date(b.deadline_at).getTime() - new Date(b.created_at).getTime());
  const hh = Math.floor(left / 3600000);
  const mm = Math.floor((left % 3600000) / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  const first = data.invites[0];
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-sm)]">
      <div className="relative flex flex-col gap-4 bg-gradient-to-br from-leaf-900 via-leaf-800 to-leaf-700 px-6 py-5 text-white sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/5" />
        <div aria-hidden className="pointer-events-none absolute right-24 -bottom-24 h-48 w-48 rounded-full bg-white/5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-leaf-100/90">
            <span className="rounded-full bg-white/10 px-2 py-0.5 font-medium">{b.mode === "save_money" ? "Save money" : "Close fast"}</span>
            <span>Started {when(b.created_at)}</span>
            {b.source_filename && (
              <span className="flex items-center gap-1">
                <FileSpreadsheet className="h-3.5 w-3.5" /> {b.source_filename}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-[22px] font-semibold tracking-tight sm:truncate">{campaignName(data)}</h1>
          {first && (
            <p className="mt-0.5 text-[13px] text-leaf-100/80">
              {first.deliverables} · post by {first.post_deadline} · {data.invites.length} creator{data.invites.length === 1 ? "" : "s"}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-leaf-100/70">{done ? "Summary sent" : "Deal clock"}</div>
          <div className="num text-[34px] font-semibold leading-none tracking-tight">
            {done ? duration(data.stats.cycle_seconds) : `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`}
          </div>
          <div className="mt-1 text-[12px] text-leaf-100/80">{done ? "from upload to summary" : "left in the 2-hour window"}</div>
        </div>
        {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>}
      </div>
      <div className="px-6 py-3">
        <Progress value={done ? 100 : (1 - left / total) * 100} label="Time elapsed in the two-hour window" tone={done ? "leaf" : "amber"} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ KPIs

export function KpiRow({ data }: { data: BatchData }) {
  const s = data.stats;
  const target = s.target_slots ?? s.total;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Kpi label="Slots filled" value={`${s.confirmed}/${target}`} hint={<Progress value={s.confirmed} max={target} label="Slots filled" />} icon={<CheckCircle2 className="h-4 w-4" />} tone="leaf" />
      <Kpi label="Needs your decision" value={s.escalated} hint={s.escalated ? "Outside the brief: see below" : "Nothing waiting on you"} icon={<AlertCircle className="h-4 w-4" />} tone={s.escalated ? "orange" : "neutral"} />
      <Kpi label="Confirmed spend" value={inr(s.confirmed_spend)} hint={`Deals above approved max: ${s.deals_above_max}`} icon={<IndianRupee className="h-4 w-4" />} />
      <Kpi label="Avg reply time" value={duration(s.avg_reply_seconds)} hint={`${s.keen_count} keen (under 15 min)`} icon={<Timer className="h-4 w-4" />} />
    </div>
  );
}

// ------------------------------------------------------------------ pipeline

export function Pipeline({ data }: { data: BatchData }) {
  const inv = data.invites;
  const replied = inv.filter((i) => i.first_reply_at).length;
  const stages = [
    { label: "Invited", n: inv.length, tone: "bg-sky-500" },
    { label: "Replied", n: replied, tone: "bg-violet-500" },
    { label: "In negotiation", n: inv.filter((i) => ["NEGOTIATING", "CLARIFYING"].includes(i.state)).length, tone: "bg-amber-500" },
    { label: "Confirmed", n: data.stats.confirmed, tone: "bg-emerald-500" },
  ];
  const outcomes = [
    { k: "CONFIRMED", n: data.stats.confirmed },
    { k: "ESCALATED", n: data.stats.escalated },
    { k: "DECLINED", n: data.stats.declined },
    { k: "NO_RESPONSE", n: data.stats.no_response },
  ];
  const max = Math.max(1, inv.length);
  return (
    <Card title="Pipeline" subtitle={`${data.stats.closed} of ${data.stats.total} settled · ${data.stats.open} still in play`}>
      <ol className="space-y-3">
        {stages.map((s) => (
          <li key={s.label}>
            <div className="mb-1 flex justify-between text-[12.5px]">
              <span className="font-medium text-ink-2">{s.label}</span>
              <span className="num text-muted">{s.n}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-zinc-100">
              <div className={cx("h-full rounded-full transition-all duration-500", s.tone)} style={{ width: `${(s.n / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {outcomes.map((o) => (
          <div key={o.k} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-inset ring-line">
            <StateChip state={o.k} />
            <span className="num text-[15px] font-semibold">{o.n}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ board

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "OPEN", label: "In play" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "ESCALATED", label: "Needs you" },
  { key: "CLOSED", label: "Closed" },
] as const;

export function Board({ data, onSelect, selected }: { data: BatchData; onSelect: (uid: string) => void; selected: string | null }) {
  const now = useNow(10_000);
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number]["key"]>("ALL");
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.invites.filter((i) => {
      if (s && !`${i.invite_id} ${i.creator_name} ${i.niche ?? ""}`.toLowerCase().includes(s)) return false;
      if (f === "OPEN") return !TERMINAL.includes(i.state);
      if (f === "CLOSED") return ["DECLINED", "NO_RESPONSE"].includes(i.state);
      if (f === "CONFIRMED" || f === "ESCALATED") return i.state === f;
      return true;
    });
  }, [data.invites, q, f]);
  const count = (k: string) =>
    k === "ALL" ? data.invites.length : k === "OPEN" ? data.invites.filter((i) => !TERMINAL.includes(i.state)).length : k === "CLOSED" ? data.invites.filter((i) => ["DECLINED", "NO_RESPONSE"].includes(i.state)).length : data.invites.filter((i) => i.state === k).length;

  return (
    <Card
      title="Creators in this campaign"
      subtitle="Live status for every invitation. Select a row to see the conversation and every decision."
      flush
      action={
        <label className="relative block">
          <span className="sr-only">Search creators</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-8 w-40 rounded-lg border border-line bg-surface pl-8 pr-2 text-[13px] outline-none focus:border-leaf-500 sm:w-48" />
        </label>
      }
    >
      <div className="flex gap-1 overflow-x-auto border-b border-line px-5 pb-2">
        {FILTERS.map((x) => (
          <button
            key={x.key}
            onClick={() => setF(x.key)}
            aria-pressed={f === x.key}
            className={cx("flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px] font-medium", f === x.key ? "bg-leaf-50 text-leaf-800" : "text-muted hover:bg-zinc-100")}
          >
            {x.label}
            <span className={cx("num rounded px-1 text-[11px]", f === x.key ? "bg-leaf-100" : "bg-zinc-100")}>{count(x.key)}</span>
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" />} title="No creators match" body="Try another filter or clear the search." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[11.5px] font-medium uppercase tracking-wide text-subtle">
                <th className="px-5 py-2.5 font-medium">Creator</th>
                <th className="py-2.5 font-medium">Status</th>
                <th className="py-2.5 text-right font-medium">Fee on file</th>
                <th className="py-2.5 text-right font-medium">On the table</th>
                <th className="py-2.5 text-center font-medium">Rounds</th>
                <th className="px-5 py-2.5 text-right font-medium">Last activity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => {
                const last = [i.last_inbound_at, i.last_outbound_at, i.closed_at].filter(Boolean).sort().at(-1) ?? i.invited_at;
                const keen = i.reply_seconds !== null && i.reply_seconds <= KEEN_SECONDS;
                const fee = i.state === "CONFIRMED" ? i.final_fee : ["DECLINED", "NO_RESPONSE"].includes(i.state) ? null : i.current_offer;
                return (
                  <tr
                    key={i.uid}
                    tabIndex={0}
                    onClick={() => onSelect(i.uid)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(i.uid))}
                    className={cx("cursor-pointer border-t border-line transition-colors hover:bg-surface-2", selected === i.uid && "bg-leaf-50 hover:bg-leaf-50")}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={i.creator_name} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium text-ink">
                            {i.creator_name}
                            {keen && <Badge tone="leaf">Keen</Badge>}
                          </div>
                          <div className="text-[12px] text-muted">
                            <span className="font-mono">{i.invite_id}</span> · {i.niche}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3">
                      <StateChip state={i.state} />
                    </td>
                    <td className="num py-3 text-right text-muted">{inr(i.standard_fee)}</td>
                    <td className={cx("num py-3 text-right", i.state === "CONFIRMED" ? "font-semibold text-emerald-700" : "text-ink")}>{inr(fee)}</td>
                    <td className="num py-3 text-center text-muted">{i.rounds}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-[12px] text-muted">{ago(last, now)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ needs you

export function NeedsYou({ data, onSelect }: { data: BatchData; onSelect: (uid: string) => void }) {
  const esc = data.invites.filter((i) => i.state === "ESCALATED");
  return (
    <Card title="Needs your decision" subtitle="Requests outside the brief. Nothing has been agreed or refused." action={esc.length ? <Badge tone="orange">{esc.length} open</Badge> : undefined}>
      {esc.length === 0 ? (
        <div className="flex items-center gap-3 rounded-lg bg-surface-2 p-3 text-[13px] text-muted ring-1 ring-inset ring-line">
          <ShieldCheck className="h-4 w-4 text-leaf-600" /> All clear. Exclusivity, ad reuse or other extra asks will appear here and in an ESCALATION email.
        </div>
      ) : (
        <ul className="space-y-3">
          {esc.map((i) => {
            const d = [...(data.decisions ?? [])].reverse().find((x) => x.invite_uid === i.uid && x.to_state === "ESCALATED");
            const topics = (i.reason ?? "").split(",").filter(Boolean);
            return (
              <li key={i.uid} className="rounded-xl border border-orange-200 bg-orange-50/40 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Avatar name={i.creator_name} size={28} />
                  <span className="font-medium">{i.creator_name}</span>
                  <span className="font-mono text-[12px] text-muted">{i.invite_id}</span>
                  <div className="ml-auto flex flex-wrap gap-1">
                    {topics.map((t) => (
                      <Badge key={t} tone="orange">
                        {TOPIC_LABEL[t] ?? t}
                      </Badge>
                    ))}
                  </div>
                </div>
                {d?.classifier?.justification_quote && <blockquote className="mt-3 border-l-2 border-orange-300 pl-3 text-[13.5px] italic text-ink-2">“{d.classifier.justification_quote}”</blockquote>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
                  <span>
                    Fee on the table {inr(i.current_offer)} · decide in <span className="font-mono">ESCALATION [{i.invite_id}]</span>
                  </span>
                  <button onClick={() => onSelect(i.uid)} className="flex items-center gap-1 font-medium text-leaf-700 hover:underline">
                    Open conversation <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ ROI + insight panels

export function RoiPanel({ data }: { data: BatchData }) {
  const [minutes, setMinutes] = useState(25);
  const [overrun, setOverrun] = useState(2000);
  const s = data.stats;
  const hours = (s.handled_automatically * minutes) / 60;
  const leakage = Math.round(s.confirmed * 0.25 * overrun);
  return (
    <Card title="Impact" subtitle="What automation saved on this campaign">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Handled automatically" value={s.handled_automatically} />
        <Stat label="Manager touches" value={s.manager_touches} hint="escalations only" />
        <Stat label="Negotiation savings" value={inr(s.negotiation_savings)} hint="ask minus final fee" />
        <Stat label="Deals above max" value={<span className="text-emerald-700">{s.deals_above_max}</span>} hint="enforced in code" />
        <Stat label="Hours saved (est.)" value={hours.toFixed(1)} />
        <Stat label="Overrun avoided (est.)" value={inr(leakage)} />
      </div>
      <details className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-muted ring-1 ring-inset ring-line">
        <summary className="cursor-pointer select-none font-medium text-ink-2">Assumptions</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label>
            Minutes per creator today
            <input type="number" min={0} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 0)} className="mt-1 w-full rounded-md border border-line bg-surface px-2 py-1 text-ink" />
          </label>
          <label>
            Avg overrun per deal (₹)
            <input type="number" min={0} value={overrun} onChange={(e) => setOverrun(Number(e.target.value) || 0)} className="mt-1 w-full rounded-md border border-line bg-surface px-2 py-1 text-ink" />
          </label>
        </div>
        <p className="mt-2">Estimates use these two assumptions and the brief’s “one deal in four over budget”.</p>
      </details>
    </Card>
  );
}

export function InsightsPanel({ data }: { data: BatchData }) {
  const s = data.stats;
  const reasons = Object.entries(s.decline_reasons);
  const share = s.asked_above_standard_share;
  return (
    <Card title="Signals" subtitle="Fee drift and why creators said no">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Asked above standard" value={share === null ? "–" : `${Math.round(share * 100)}%`} />
        <Stat label="Avg ask vs standard" value={s.avg_ask_ratio === null ? "–" : `${s.avg_ask_ratio.toFixed(2)}×`} />
      </div>
      {share !== null && share >= 0.5 && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-[12px] text-amber-900 ring-1 ring-inset ring-amber-200">
          <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Half or more asked above the fee on file. Consider updating standard fees.
        </p>
      )}
      <div className="mt-4">
        <div className="mb-2 text-[12px] font-medium text-muted">Decline reasons</div>
        {reasons.length === 0 ? (
          <p className="text-[12.5px] text-subtle">No declines yet.</p>
        ) : (
          <ul className="space-y-2">
            {reasons.map(([k, v]) => (
              <li key={k}>
                <div className="mb-1 flex justify-between text-[12.5px]">
                  <span>{DECLINE_LABEL[k] ?? k}</span>
                  <span className="num font-medium">{v}</span>
                </div>
                <Progress value={v} max={Math.max(1, s.declined)} tone="orange" label={DECLINE_LABEL[k] ?? k} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ drawer with unified timeline

type TimelineItem = { at: string; kind: "msg"; m: Msg } | { at: string; kind: "dec"; d: Decision };

export function InviteDrawer({ data, uid, onClose }: { data: BatchData; uid: string; onClose: () => void }) {
  const inv = data.invites.find((i) => i.uid === uid);
  const closeRef = useRef<HTMLButtonElement>(null);
  const items = useMemo<TimelineItem[]>(() => {
    const ms: TimelineItem[] = (data.messages ?? []).filter((m) => m.invite_uid === uid).map((m) => ({ at: m.created_at, kind: "msg", m }));
    const ds: TimelineItem[] = (data.decisions ?? []).filter((d) => d.invite_uid === uid).map((d) => ({ at: d.at, kind: "dec", d }));
    // Same moment: the creator's reply, then the decision it caused, then our email.
    const rank = (x: TimelineItem) => (x.kind === "dec" ? 1 : x.m.direction === "IN" ? 0 : 2);
    return [...ms, ...ds].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || rank(a) - rank(b));
  }, [data.messages, data.decisions, uid]);
  useEffect(() => {
    closeRef.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!inv) return null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`${inv.creator_name} conversation`}>
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="slide-in absolute right-0 top-0 flex h-full w-full max-w-[560px] flex-col bg-surface shadow-[var(--shadow-lg)]">
        <header className="border-b border-line px-6 py-4">
          <div className="flex items-start gap-3">
            <Avatar name={inv.creator_name} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-semibold">{inv.creator_name}</h2>
                <StateChip state={inv.state} />
              </div>
              <p className="text-[12.5px] text-muted">
                <span className="font-mono">{inv.invite_id}</span> · {inv.niche} · {inv.creator_email}
              </p>
            </div>
            <button ref={closeRef} onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-zinc-100">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat label="Fee on file" value={inr(inv.standard_fee)} />
            <Stat label={inv.state === "CONFIRMED" ? "Final fee" : "On the table"} value={inr(inv.state === "CONFIRMED" ? inv.final_fee : inv.current_offer)} />
            <Stat label="Highest ask" value={inr(inv.highest_ask)} />
          </div>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-subtle">Timeline</h3>
          {items.length === 0 ? (
            <EmptyState icon={<Inbox className="h-5 w-5" />} title="No activity yet" />
          ) : (
            <ol className="relative space-y-4 border-l border-line pl-5">
              {items.map((it) =>
                it.kind === "dec" ? (
                  <li key={`d-${it.d.id}`} className="relative">
                    <span className="absolute -left-[27px] top-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-leaf-600 ring-4 ring-surface" />
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                      <Badge tone="leaf">{it.d.rule}</Badge>
                      <span className="font-medium text-ink-2">{RULE_TEXT[it.d.rule] ?? it.d.action}</span>
                      <span className="ml-auto">{timeOnly(it.d.at)}</span>
                    </div>
                    <p className="mt-1 text-[13px] text-ink">{it.d.explanation}</p>
                    {it.d.classifier?.justification_quote && <p className="mt-1 text-[12px] italic text-muted">Read from “{it.d.classifier.justification_quote}”</p>}
                  </li>
                ) : (
                  <li key={`m-${it.m.id}`} className="relative">
                    <span className={cx("absolute -left-[29px] top-0 grid h-[18px] w-[18px] place-items-center rounded-full ring-4 ring-surface", it.m.direction === "IN" ? "bg-sky-100 text-sky-700" : "bg-zinc-100 text-ink-2")}>
                      {it.m.direction === "IN" ? <MessageSquareReply className="h-2.5 w-2.5" /> : <Mail className="h-2.5 w-2.5" />}
                    </span>
                    <div className={cx("rounded-xl border p-3.5", it.m.direction === "IN" ? "border-sky-200 bg-sky-50/50" : "border-line bg-surface-2")}>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
                        <span className="font-semibold text-ink">{it.m.direction === "IN" ? inv.creator_name : it.m.kind === "ESCALATION" ? "To manager" : "Glowleaf"}</span>
                        <Badge>{it.m.kind}</Badge>
                        {it.m.direction === "OUT" && <Badge tone={it.m.delivery === "SENT" ? "leaf" : it.m.delivery === "FAILED" ? "rose" : "neutral"}>{it.m.delivery}</Badge>}
                        {it.m.source === "ai" && (
                          <Badge tone="violet">
                            <Sparkles className="h-3 w-3" /> AI draft
                          </Badge>
                        )}
                        <span className="ml-auto">{timeOnly(it.m.created_at)}</span>
                      </div>
                      <div className="mt-1.5 text-[12.5px] font-medium text-ink-2">{it.m.subject}</div>
                      <pre className="mt-1.5 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-ink">{it.m.body_text ?? "Sending…"}</pre>
                    </div>
                  </li>
                ),
              )}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}

// ------------------------------------------------------------------ full campaign view

export function CampaignView({ data, headerActions }: { data: BatchData; headerActions?: React.ReactNode }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <RunHeader data={data} actions={headerActions} />
      <KpiRow data={data} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Board data={data} onSelect={setSelected} selected={selected} />
          <NeedsYou data={data} onSelect={setSelected} />
        </div>
        <div className="space-y-6">
          <Pipeline data={data} />
          <RoiPanel data={data} />
          <InsightsPanel data={data} />
        </div>
      </div>
      {selected && <InviteDrawer data={data} uid={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

export function CampaignSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading campaign">
      <div className="h-[132px] rounded-2xl shimmer" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[104px] rounded-xl shimmer" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="h-[420px] rounded-xl shimmer" />
        <div className="h-[420px] rounded-xl shimmer" />
      </div>
    </div>
  );
}


export function RunStatus({ status }: { status: string }) {
  return status === "DONE" ? (
    <Badge tone="leaf">
      <CheckCircle2 className="h-3 w-3" /> Summary sent
    </Badge>
  ) : (
    <Badge tone="amber">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" /> Running
    </Badge>
  );
}
