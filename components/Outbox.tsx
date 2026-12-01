"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Inbox, Mail, Search, Sparkles } from "lucide-react";
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, cx, useFetch, when } from "./ui";

type Mailx = { id: string; kind: string; to: string; subject: string; delivery: string; created_at: string; body_text: string | null; source: string | null; batch_id: string | null };
const KIND_TONE: Record<string, "leaf" | "orange" | "rose" | "sky" | "violet" | "amber" | "neutral"> = {
  SUMMARY: "leaf",
  ESCALATION: "orange",
  ERROR: "rose",
  CONFIRM: "leaf",
  INVITE: "sky",
  COUNTER: "amber",
  CLARIFY: "violet",
  REMINDER: "neutral",
  DECLINE: "rose",
};
const DELIVERY_HELP: Record<string, string> = {
  SENT: "Delivered through Gmail",
  SIMULATED: "Test address or log mode: recorded, not sent",
  SKIPPED_SUPPRESSED: "Creator opted out: not sent",
  FAILED: "Gmail rejected it; will not retry",
  QUEUED: "Waiting to send",
  SENDING: "Sending",
};

export default function Outbox() {
  const [batch, setBatch] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setBatch(new URLSearchParams(window.location.search).get("batch"));
    setReady(true);
  }, []);
  const { data, error, loading, reload } = useFetch<{ emails: Mailx[] }>(ready ? `/api/outbox${batch ? `?batch_id=${batch}` : ""}` : null, 6_000);
  const [kind, setKind] = useState("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  // Newest first; at the same moment the summary leads (it is the last thing the desk sends).
  const mails = useMemo(
    () =>
      [...(data?.emails ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || Number(b.kind === "SUMMARY") - Number(a.kind === "SUMMARY"),
      ),
    [data],
  );
  const kinds = ["ALL", ...Array.from(new Set(mails.map((m) => m.kind)))];
  const shown = mails.filter((m) => (kind === "ALL" || m.kind === kind) && (!q.trim() || `${m.subject} ${m.to}`.toLowerCase().includes(q.trim().toLowerCase())));
  const current = shown.find((m) => m.id === open) ?? shown[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description={
          <>
            Every email the desk sent or recorded{batch ? " for this campaign" : ""}. Test addresses (example.com, .test) are never really sent.{" "}
            {batch && (
              <Link href="/outbox" className="font-medium text-leaf-700 hover:underline">
                Show all
              </Link>
            )}
          </>
        }
      />
      {error && <ErrorState message={error} onRetry={reload} />}
      <Card flush>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex flex-wrap gap-1">
            {kinds.map((k) => (
              <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={cx("rounded-md px-2.5 py-1 text-[12.5px] font-medium", kind === k ? "bg-leaf-50 text-leaf-800" : "text-muted hover:bg-zinc-100")}>
                {k === "ALL" ? "All" : k.charAt(0) + k.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <label className="relative">
            <span className="sr-only">Search messages</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subject or recipient" className="h-8 w-60 rounded-lg border border-line pl-8 pr-2 text-[13px] outline-none focus:border-leaf-500" />
          </label>
        </div>
        {loading ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <EmptyState icon={<Inbox className="h-5 w-5" />} title="No messages yet" body="Invitations, replies, escalations and the summary will appear here." />
        ) : (
          <div className="grid min-h-[520px] md:grid-cols-[minmax(0,380px)_1fr]">
            <ul className="max-h-[640px] divide-y divide-line overflow-y-auto border-b border-line md:border-b-0 md:border-r">
              {shown.map((m) => (
                <li key={m.id}>
                  <button onClick={() => setOpen(m.id)} aria-current={current?.id === m.id} className={cx("w-full px-5 py-3 text-left hover:bg-surface-2", current?.id === m.id && "bg-leaf-50/60")}>
                    <div className="flex items-center gap-2">
                      <Badge tone={KIND_TONE[m.kind] ?? "neutral"}>{m.kind}</Badge>
                      <span className="ml-auto text-[11.5px] text-subtle">{when(m.created_at)}</span>
                    </div>
                    <div className="mt-1 truncate text-[13px] font-medium text-ink">{m.subject}</div>
                    <div className="truncate text-[12px] text-muted">to {m.to}</div>
                  </button>
                </li>
              ))}
            </ul>
            {current && (
              <article className="min-w-0 p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={KIND_TONE[current.kind] ?? "neutral"}>{current.kind}</Badge>
                  <Badge tone={current.delivery === "SENT" ? "leaf" : current.delivery === "FAILED" ? "rose" : "neutral"}>{current.delivery}</Badge>
                  {current.source === "ai" && (
                    <Badge tone="violet">
                      <Sparkles className="h-3 w-3" /> AI draft, checked by guard
                    </Badge>
                  )}
                </div>
                <h2 className="mt-3 text-[17px] font-semibold">{current.subject}</h2>
                <dl className="mt-2 grid grid-cols-[60px_1fr] gap-y-1 text-[12.5px]">
                  <dt className="text-muted">To</dt>
                  <dd className="break-all">{current.to}</dd>
                  <dt className="text-muted">Sent</dt>
                  <dd>{when(current.created_at)}</dd>
                  <dt className="text-muted">Status</dt>
                  <dd>{DELIVERY_HELP[current.delivery] ?? current.delivery}</dd>
                </dl>
                <div className="mt-5 rounded-xl bg-surface-2 p-5 ring-1 ring-inset ring-line">
                  {current.body_text ? (
                    <pre className="whitespace-pre-wrap font-sans text-[13.5px] leading-relaxed text-ink">{current.body_text}</pre>
                  ) : (
                    <p className="flex items-center gap-2 text-[13px] text-muted">
                      <Mail className="h-4 w-4" /> Body not available yet.
                    </p>
                  )}
                </div>
              </article>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
