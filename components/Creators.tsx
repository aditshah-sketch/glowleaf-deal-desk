"use client";
import { useMemo, useState } from "react";
import { ArrowDownUp, Search, Users } from "lucide-react";
import { Avatar, Badge, Card, EmptyState, ErrorState, Kpi, PageHeader, Progress, Skeleton, cx, duration, useFetch } from "./ui";

type Row = { email: string; name: string | null; niche: string | null; invites: number; replies: number; avg_reply_seconds: number | null; confirmed: number; declined: number; escalated: number; avg_ask_ratio: number | null; asks: number; campaigns: number };
type SortKey = "invites" | "accept" | "reply" | "ask";

export default function Creators() {
  const { data, error, loading, reload } = useFetch<{ ok: boolean; creators: Row[] }>("/api/insights", 30_000);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("invites");
  const rows = useMemo(() => {
    const list = (data?.creators ?? []).filter((r) => !q.trim() || `${r.name ?? ""} ${r.niche ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
    const acc = (r: Row) => (r.invites ? r.confirmed / r.invites : 0);
    const key: Record<SortKey, (r: Row) => number> = {
      invites: (r) => -r.invites,
      accept: (r) => -acc(r),
      reply: (r) => r.avg_reply_seconds ?? 1e12,
      ask: (r) => -(r.avg_ask_ratio ?? 0),
    };
    return [...list].sort((a, b) => key[sort](a) - key[sort](b));
  }, [data, q, sort]);
  const all = data?.creators ?? [];
  const replied = all.filter((r) => r.avg_reply_seconds !== null);
  const avgReply = replied.length ? replied.reduce((s, r) => s + (r.avg_reply_seconds ?? 0), 0) / replied.length : null;
  const askAbove = all.filter((r) => (r.avg_ask_ratio ?? 0) > 1).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Creators" description="Everyone you have worked with, across every campaign. Use it to plan fees and pick repeat partners." />
      {error && <ErrorState message={error} onRetry={reload} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Creators" value={loading ? "…" : all.length} icon={<Users className="h-4 w-4" />} tone="leaf" />
        <Kpi label="Repeat creators" value={loading ? "…" : all.filter((r) => r.campaigns > 1).length} hint="in more than one campaign" />
        <Kpi label="Avg first reply" value={duration(avgReply)} />
        <Kpi label="Asked above standard" value={loading ? "…" : askAbove} hint="consider updating fees on file" />
      </div>
      <Card
        flush
        title="Scorecard"
        subtitle="Accept rate, speed and how far asks drift from the standard fee"
        action={
          <label className="relative">
            <span className="sr-only">Search creators</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or niche" className="h-8 w-52 rounded-lg border border-line pl-8 pr-2 text-[13px] outline-none focus:border-leaf-500" />
          </label>
        }
      >
        {loading ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title={all.length ? "No creators match" : "No creators yet"} body={all.length ? "Try another search." : "Creators appear here after your first campaign."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11.5px] font-medium tracking-wide text-subtle">
                  <th className="px-5 py-2.5 font-medium uppercase">Creator</th>
                  <th className="py-2.5 text-right font-medium"><SortBtn sort={sort} setSort={setSort} k="invites">Invites</SortBtn></th>
                  <th className="w-44 py-2.5 pl-6 font-medium"><SortBtn sort={sort} setSort={setSort} k="accept">Accept rate</SortBtn></th>
                  <th className="py-2.5 text-right font-medium"><SortBtn sort={sort} setSort={setSort} k="reply">Avg reply</SortBtn></th>
                  <th className="py-2.5 text-right font-medium"><SortBtn sort={sort} setSort={setSort} k="ask">Ask vs std</SortBtn></th>
                  <th className="px-5 py-2.5 text-right font-medium uppercase">Escalations</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const rate = r.invites ? r.confirmed / r.invites : 0;
                  return (
                    <tr key={r.email} className="border-t border-line hover:bg-surface-2">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={r.name ?? r.email} />
                          <div>
                            <div className="flex items-center gap-1.5 font-medium">
                              {r.name ?? r.email}
                              {r.campaigns > 1 && <Badge tone="sky">Repeat</Badge>}
                            </div>
                            <div className="text-[12px] text-muted">{r.niche ?? "–"}</div>
                          </div>
                        </div>
                      </td>
                      <td className="num py-3 text-right">{r.invites}</td>
                      <td className="py-3 pl-6">
                        <div className="flex items-center gap-2">
                          <div className="w-24"><Progress value={rate * 100} label="Accept rate" /></div>
                          <span className="num text-[12px] text-muted">{Math.round(rate * 100)}%</span>
                        </div>
                      </td>
                      <td className="num py-3 text-right">{duration(r.avg_reply_seconds)}</td>
                      <td className={cx("num py-3 text-right", (r.avg_ask_ratio ?? 0) > 1.2 && "font-semibold text-amber-700")}>{r.avg_ask_ratio ? `${Number(r.avg_ask_ratio).toFixed(2)}×` : "–"}</td>
                      <td className="num px-5 py-3 text-right">{r.escalated || "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function SortBtn({ k, sort, setSort, children }: { k: SortKey; sort: SortKey; setSort: (k: SortKey) => void; children: React.ReactNode }) {
  return (
    <button onClick={() => setSort(k)} className={cx("inline-flex items-center gap-1 uppercase", sort === k ? "text-ink" : "hover:text-ink")} aria-pressed={sort === k}>
      {children}
      <ArrowDownUp className="h-3 w-3" />
    </button>
  );
}
