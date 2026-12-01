"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Megaphone, Plus, Search } from "lucide-react";
import { ButtonLink, Card, EmptyState, ErrorState, PageHeader, Progress, Segmented, Skeleton, useFetch, when } from "./ui";
import { RunStatus } from "./campaign";
import type { BatchListItem } from "./types";

export default function CampaignList() {
  const { data, error, loading, reload } = useFetch<{ ok: boolean; batches: BatchListItem[] }>("/api/batches", 15_000);
  const [q, setQ] = useState("");
  const [f, setF] = useState<"all" | "running" | "done">("all");
  const rows = useMemo(
    () =>
      (data?.batches ?? []).filter(
        (b) => (f === "all" || (f === "running" ? b.status === "RUNNING" : b.status === "DONE")) && (!q.trim() || (b.campaign ?? "").toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [data, q, f],
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns"
        description="Every roster you have uploaded, newest first."
        actions={
          <ButtonLink href="/campaigns/new" variant="primary">
            <Plus className="h-4 w-4" /> New campaign
          </ButtonLink>
        }
      />
      {error && <ErrorState message={error} onRetry={reload} />}
      <Card flush>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <Segmented
            label="Filter campaigns"
            value={f}
            onChange={setF}
            options={[
              { value: "all", label: "All" },
              { value: "running", label: "Running" },
              { value: "done", label: "Completed" },
            ]}
          />
          <label className="relative">
            <span className="sr-only">Search campaigns</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by campaign" className="h-8 w-56 rounded-lg border border-line pl-8 pr-2 text-[13px] outline-none focus:border-leaf-500" />
          </label>
        </div>
        {loading ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Megaphone className="h-5 w-5" />}
            title={data?.batches?.length ? "No campaigns match" : "No campaigns yet"}
            body={data?.batches?.length ? "Try another filter." : "Upload your first roster to start outreach."}
            action={!data?.batches?.length && <ButtonLink href="/campaigns/new" variant="primary">New campaign</ButtonLink>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11.5px] uppercase tracking-wide text-subtle">
                  <th className="px-5 py-2.5 font-medium">Campaign</th>
                  <th className="py-2.5 font-medium">Status</th>
                  <th className="py-2.5 font-medium">Mode</th>
                  <th className="w-48 py-2.5 font-medium">Progress</th>
                  <th className="py-2.5 text-right font-medium">Confirmed</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} className="border-t border-line hover:bg-surface-2">
                    <td className="px-5 py-3">
                      <Link href={`/campaigns/${b.id}`} className="font-medium text-ink hover:underline">
                        {b.campaign ?? "Campaign"}
                      </Link>
                      <div className="text-[12px] text-muted">
                        {when(b.created_at)} · {b.source_filename ?? "roster"}
                      </div>
                    </td>
                    <td className="py-3">
                      <RunStatus status={b.status} />
                    </td>
                    <td className="py-3 text-muted">{b.mode === "save_money" ? "Save money" : "Close fast"}</td>
                    <td className="py-3 pr-4">
                      <div className="mb-1 text-[12px] text-muted">
                        {b.closed} of {b.invites} settled
                      </div>
                      <Progress value={b.closed} max={b.invites} label="Settled" />
                    </td>
                    <td className="num py-3 text-right font-semibold">
                      {b.confirmed}
                      {b.target_slots ? <span className="font-normal text-muted"> / {b.target_slots}</span> : null}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link href={`/campaigns/${b.id}`} aria-label={`Open ${b.campaign ?? "campaign"}`} className="inline-grid h-7 w-7 place-items-center rounded-md text-subtle hover:bg-zinc-100 hover:text-ink">
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
