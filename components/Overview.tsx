"use client";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Megaphone, Plus, Send, ShieldCheck, Timer } from "lucide-react";
import { ButtonLink, Card, EmptyState, ErrorState, Kpi, PageHeader, ago, useFetch, when } from "./ui";
import { CampaignSkeleton, CampaignView, RunStatus } from "./campaign";
import type { BatchData, BatchListItem } from "./types";

export default function Overview() {
  const list = useFetch<{ ok: boolean; batches: BatchListItem[] }>("/api/batches", 15_000);
  const latest = list.data?.batches?.[0];
  const detail = useFetch<BatchData>(latest ? `/api/batches/${latest.id}?include=messages,decisions` : null, 5_000);
  const batches = list.data?.batches ?? [];
  const totals = batches.reduce(
    (a, b) => ({ invites: a.invites + b.invites, confirmed: a.confirmed + b.confirmed, closed: a.closed + b.closed }),
    { invites: 0, confirmed: 0, closed: 0 },
  );
  const running = batches.filter((b) => b.status === "RUNNING").length;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        title="Good to see you"
        description="Upload a roster once. Every creator ends confirmed or clearly accounted for, inside approved fees."
        actions={
          <ButtonLink href="/campaigns/new" variant="primary">
            <Plus className="h-4 w-4" /> New campaign
          </ButtonLink>
        }
      />

      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}

      {list.loading ? (
        <CampaignSkeleton />
      ) : batches.length === 0 && !list.error ? (
        <Card>
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title="No campaigns yet"
            body="Start with the roster template: one sheet of creators with their standard and approved fees, one sheet of invitations. We’ll email every creator, negotiate inside your limits and send you one summary."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/campaigns/new" variant="primary">
                  <Plus className="h-4 w-4" /> Create your first campaign
                </ButtonLink>
                <a href="/api/template" className="inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-medium text-ink-2 ring-1 ring-inset ring-line-strong hover:bg-surface-2">
                  Download template
                </a>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Campaigns running" value={running} hint={`${batches.length} in total`} icon={<Megaphone className="h-4 w-4" />} tone="leaf" />
            <Kpi label="Creators contacted" value={totals.invites} hint="across all campaigns" icon={<Send className="h-4 w-4" />} />
            <Kpi label="Deals confirmed" value={totals.confirmed} hint={totals.invites ? `${Math.round((totals.confirmed / totals.invites) * 100)}% acceptance` : undefined} icon={<CheckCircle2 className="h-4 w-4" />} />
            <Kpi label="Deals above approved max" value={0} hint="blocked in code and by a database check" icon={<ShieldCheck className="h-4 w-4" />} />
          </div>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Latest campaign</h2>
              {latest && (
                <Link href={`/campaigns/${latest.id}`} className="flex items-center gap-1 text-[13px] font-medium text-leaf-700 hover:underline">
                  Open campaign <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
            {detail.error && <ErrorState message={detail.error} onRetry={detail.reload} />}
            {detail.data?.ok ? <CampaignView data={detail.data} /> : !detail.error && <CampaignSkeleton />}
          </section>

          {batches.length > 1 && (
            <Card title="Recent campaigns" flush action={<Link href="/campaigns" className="text-[13px] font-medium text-leaf-700 hover:underline">View all</Link>}>
              <ul className="divide-y divide-line">
                {batches.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <Link href={`/campaigns/${b.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-surface-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{b.campaign ?? "Campaign"}</span>
                        <span className="text-[12px] text-muted">{when(b.created_at)} · {b.invites} creator{b.invites === 1 ? "" : "s"}</span>
                      </span>
                      <span className="num text-[12.5px] text-muted">{b.confirmed} confirmed</span>
                      <RunStatus status={b.status} />
                      <span className="hidden items-center gap-1 text-[12px] text-subtle sm:flex">
                        <Timer className="h-3.5 w-3.5" /> {ago(b.created_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
