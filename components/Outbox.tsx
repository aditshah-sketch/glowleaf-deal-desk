"use client";
import { useEffect, useState } from "react";
import { Card, getJson } from "./ui";

type Mail = { id: string; kind: string; to: string; subject: string; delivery: string; created_at: string; body_text: string | null; source: string | null; batch_id: string | null };
const KIND_CLS: Record<string, string> = {
  SUMMARY: "bg-leaf text-white",
  ESCALATION: "bg-orange-100 text-orange-900",
  ERROR: "bg-rose-100 text-rose-900",
  CONFIRM: "bg-emerald-100 text-emerald-900",
};

export default function Outbox() {
  const [batch, setBatch] = useState<string | null>(null);
  const [mails, setMails] = useState<Mail[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState("ALL");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("batch");
    setBatch(q);
    const load = () => getJson<{ emails: Mail[] }>(`/api/outbox${q ? `?batch_id=${q}` : ""}`).then((r) => setMails(r.emails ?? [])).catch(() => undefined);
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  const kinds = ["ALL", ...Array.from(new Set(mails.map((m) => m.kind)))];
  const shown = kind === "ALL" ? mails : mails.filter((m) => m.kind === kind);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Outbox</h1>
        <p className="text-sm text-muted">
          Every email the system sent or logged{batch ? " for this campaign run" : " (latest 200)"}. Test addresses (example.com, .test) are never really sent: they show as SIMULATED.
          {batch && (
            <>
              {" "}
              <a className="underline text-leaf-2" href="/outbox">
                Show all
              </a>
            </>
          )}
        </p>
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {kinds.map((k) => (
            <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={`rounded-full px-3 py-1 text-xs font-medium border ${kind === k ? "border-leaf bg-mint text-leaf" : "border-line"}`}>
              {k}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-muted">No emails yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((m) => (
              <li key={m.id}>
                <button onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id} className="w-full py-2.5 text-left grid gap-1 sm:grid-cols-[110px_1fr_auto] sm:items-center">
                  <span className={`w-fit rounded px-2 py-0.5 text-[11px] font-semibold ${KIND_CLS[m.kind] ?? "bg-soft text-ink"}`}>{m.kind}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{m.subject}</span>
                    <span className="block truncate text-xs text-muted">to {m.to}</span>
                  </span>
                  <span className="text-xs text-muted whitespace-nowrap">
                    {m.delivery} · {new Date(m.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </button>
                {open === m.id && <pre className="mb-3 whitespace-pre-wrap rounded-lg bg-soft p-3 font-sans text-sm">{m.body_text ?? "(no body)"}</pre>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
