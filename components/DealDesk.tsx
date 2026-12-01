"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card, RULE_TEXT, Stat, StateChip, ago, duration, getJson, inr, useNow } from "./ui";

type Err = { code: string; sheet: string | null; row: number | null; message: string };
type Invite = {
  uid: string; invite_id: string; creator_id: string; creator_name: string; creator_email: string; niche: string | null;
  state: string; standard_fee: number; current_offer: number | null; final_fee: number | null; highest_ask: number | null;
  rounds: number; reason: string | null; invited_at: string | null; first_reply_at: string | null;
  last_outbound_at: string | null; last_inbound_at: string | null; closed_at: string | null; reply_seconds: number | null;
};
type Msg = { id: string; invite_uid: string | null; direction: "IN" | "OUT"; kind: string; to: string; from: string; subject: string; delivery: string; created_at: string; body_text: string | null; source: string | null };
type Decision = { id: string; invite_uid: string; invite_id: string; at: string; trigger: string; rule: string; action: string; from_state: string; to_state: string; explanation: string; classifier: { justification_quote?: string; out_of_brief?: string[] } | null };
type BatchData = {
  ok: boolean;
  batch: { id: string; created_at: string; mode: string; deadline_at: string; status: string; summary_sent_at: string | null; target_slots: number | null; source_filename: string | null };
  invites: Invite[];
  stats: {
    total: number; closed: number; confirmed: number; declined: number; no_response: number; escalated: number; open: number;
    deals_above_max: number; negotiation_savings: number; confirmed_spend: number; standard_spend: number; manager_touches: number;
    handled_automatically: number; cycle_seconds: number | null; avg_reply_seconds: number | null; asked_above_standard_share: number | null;
    avg_ask_ratio: number | null; decline_reasons: Record<string, number>; keen_count: number; target_slots: number | null;
  };
  messages: Msg[];
  decisions: Decision[];
};
type BatchListItem = { id: string; created_at: string; mode: string; status: string; invites: number; closed: number; confirmed: number; source_filename: string | null };

const TERMINAL = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
const KEEN_SECONDS = 900;
const DECLINE_LABEL: Record<string, string> = {
  CREATOR_DECLINED: "Said no",
  ABOVE_MAX: "Wanted more than approved",
  UNCLEAR_TWICE: "Unclear twice",
  ROUND_LIMIT: "Round limit",
  OPTED_OUT: "Asked not to be emailed",
};
const TOPIC_LABEL: Record<string, string> = {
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

export default function DealDesk() {
  const [batchId, setBatchId] = useState<string | null>(null);
  const [data, setData] = useState<BatchData | null>(null);
  const [batches, setBatches] = useState<BatchListItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("batch");
    if (q) setBatchId(q);
    getJson<{ batches: BatchListItem[] }>("/api/batches").then((r) => {
      setBatches(r.batches ?? []);
      if (!q && r.batches?.[0]) setBatchId(r.batches[0].id);
    }).catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    if (!batchId) return;
    try {
      const r = await getJson<BatchData>(`/api/batches/${batchId}?include=messages,decisions`);
      if (r.ok) setData(r);
    } catch {
      /* keep last good state */
    }
  }, [batchId]);

  useEffect(() => {
    setData(null);
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  const choose = (id: string) => {
    setBatchId(id);
    setSelected(null);
    const u = new URL(window.location.href);
    u.searchParams.set("batch", id);
    window.history.replaceState(null, "", u.toString());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Deal Desk</h1>
          <p className="text-sm text-muted">Upload the roster once. Every creator ends confirmed or clearly accounted for, inside approved fees.</p>
        </div>
        {batches.length > 0 && (
          <label className="text-sm text-muted flex items-center gap-2">
            Campaign run
            <select
              className="rounded-md border border-line bg-white px-2 py-1.5 text-ink text-sm max-w-[280px]"
              value={batchId ?? ""}
              onChange={(e) => choose(e.target.value)}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {new Date(b.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {b.invites} invites · {b.status === "DONE" ? "done" : "running"}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <UploadCard
        onStarted={(id) => {
          choose(id);
          getJson<{ batches: BatchListItem[] }>("/api/batches").then((r) => setBatches(r.batches ?? []));
        }}
      />

      {batchId && !data && <div className="text-sm text-muted">Loading campaign…</div>}
      {data && (
        <>
          <ClockCard data={data} />
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <Board data={data} onSelect={setSelected} selected={selected} />
              <NeedsYou data={data} onSelect={setSelected} />
            </div>
            <div className="space-y-6">
              <Roi data={data} />
              <Drift data={data} />
              <DeclineReasons data={data} />
            </div>
          </div>
          <Scorecard refreshKey={data.stats.closed} />
          {selected && <Drawer data={data} uid={selected} onClose={() => setSelected(null)} />}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ upload

function UploadCard({ onStarted }: { onStarted: (id: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<{ ok: boolean; errors?: Err[]; summary?: { creators: number; invites: number } } | null>(null);
  const [mode, setMode] = useState<"close_fast" | "save_money">("close_fast");
  const [manager, setManager] = useState("");
  const [slots, setSlots] = useState("");
  const [busy, setBusy] = useState<"checking" | "starting" | null>(null);
  const [startErr, setStartErr] = useState<Err[] | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = async (f: File | null) => {
    setFile(f);
    setCheck(null);
    setStartErr(null);
    if (!f) return;
    setBusy("checking");
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/validate", { method: "POST", body: fd });
      setCheck(await r.json());
    } catch {
      setCheck({ ok: false, errors: [{ code: "NETWORK", sheet: null, row: null, message: "Could not reach the server. Try again." }] });
    } finally {
      setBusy(null);
    }
  };

  const start = async () => {
    if (!file) return;
    setBusy("starting");
    setStartErr(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mode", mode);
    if (manager.trim()) fd.append("uploader_email", manager.trim());
    if (slots.trim()) fd.append("target_slots", slots.trim());
    try {
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok) {
        onStarted(j.batch_id);
        setFile(null);
        setCheck(null);
        if (inputRef.current) inputRef.current.value = "";
      } else setStartErr(j.errors ?? []);
    } catch {
      setStartErr([{ code: "NETWORK", sheet: null, row: null, message: "Could not reach the server. Nothing was sent." }]);
    } finally {
      setBusy(null);
    }
  };

  const errors = startErr ?? (check && !check.ok ? check.errors ?? [] : null);

  return (
    <Card
      title="1 · Upload the roster"
      action={
        <a href="/api/template" className="text-sm font-medium text-leaf-2 underline underline-offset-2">
          Download template
        </a>
      }
    >
      <div className="grid gap-5 md:grid-cols-[1.3fr_1fr]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files?.[0] ?? null);
          }}
          className={`rounded-lg border-2 border-dashed p-5 flex flex-col items-center justify-center text-center gap-2 transition ${drag ? "border-leaf-2 bg-mint" : "border-line bg-soft"}`}
        >
          <p className="text-sm text-ink font-medium">{file ? file.name : "Drop the .xlsx here"}</p>
          <p className="text-xs text-muted">Two sheets: Creators and Invitations</p>
          <label className="mt-1 inline-flex cursor-pointer items-center rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-soft">
            Choose file
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.xlsm" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          </label>
          <div className="min-h-6 text-sm" aria-live="polite">
            {busy === "checking" && <span className="text-muted">Checking the file…</span>}
            {check?.ok && check.summary && (
              <span className="font-medium text-emerald-700">
                ✓ {check.summary.invites} creator{check.summary.invites === 1 ? "" : "s"} ready ({check.summary.creators} on the list)
              </span>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <fieldset>
            <legend className="text-xs font-medium text-muted mb-1.5">Negotiation style</legend>
            <div role="radiogroup" className="grid grid-cols-2 rounded-lg border border-line p-1 bg-soft">
              {(["close_fast", "save_money"] as const).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${mode === m ? "bg-white text-leaf shadow-sm ring-1 ring-line" : "text-muted"}`}
                >
                  {m === "close_fast" ? "Close fast" : "Save money"}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {mode === "close_fast"
                ? "Agree any ask within the approved fee. Fastest to lock the campaign."
                : "For creators who reply quickly, try one in-between counter first. Never above the approved fee."}
            </p>
          </fieldset>
          <div className="grid grid-cols-[1.6fr_1fr] gap-3">
            <label className="text-xs font-medium text-muted">
              Your email (optional)
              <input value={manager} onChange={(e) => setManager(e.target.value)} type="email" placeholder="manager@glowleaf.in" className="mt-1 w-full rounded-md border border-line px-2.5 py-1.5 text-sm text-ink" />
            </label>
            <label className="text-xs font-medium text-muted">
              Creators needed
              <input value={slots} onChange={(e) => setSlots(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="12" className="mt-1 w-full rounded-md border border-line px-2.5 py-1.5 text-sm text-ink" />
            </label>
          </div>
          <button
            onClick={start}
            disabled={!check?.ok || busy !== null}
            className="w-full rounded-lg bg-leaf px-4 py-2.5 text-sm font-semibold text-white hover:bg-leaf-2 disabled:cursor-not-allowed disabled:bg-zinc-300"
          >
            {busy === "starting" ? "Sending invites…" : "Start outreach"}
          </button>
        </div>
      </div>
      {errors && errors.length > 0 && (
        <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4">
          <p className="text-sm font-semibold text-rose-900">This file can’t be used yet. Nothing was sent to any creator.</p>
          <ul className="mt-2 space-y-1 text-sm text-rose-900">
            {errors.map((e, i) => (
              <li key={i} className="flex gap-2">
                <span className="shrink-0 font-mono text-xs mt-0.5 rounded bg-white/70 px-1.5 ring-1 ring-rose-200">{e.sheet ? `${e.sheet}${e.row ? ` row ${e.row}` : ""}` : "File"}</span>
                <span>{e.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ clock

function ClockCard({ data }: { data: BatchData }) {
  const now = useNow(1000);
  const left = Math.max(0, new Date(data.batch.deadline_at).getTime() - now);
  const total = new Date(data.batch.deadline_at).getTime() - new Date(data.batch.created_at).getTime();
  const done = data.batch.status === "DONE";
  const s = data.stats;
  const target = s.target_slots ?? s.total;
  const inFlight = data.invites.filter((i) => !TERMINAL.includes(i.state)).length;
  const elapsedShare = total > 0 ? 1 - left / total : 1;
  const behind = !done && elapsedShare > 0.5 && (s.confirmed + inFlight) / Math.max(1, target) < 0.6;
  const hh = Math.floor(left / 3600000);
  const mm = Math.floor((left % 3600000) / 60000);
  const ss = Math.floor((left % 60000) / 1000);

  return (
    <Card>
      <div className="grid gap-4 md:grid-cols-[auto_1fr_1fr] items-center">
        <div className="pr-4 md:border-r border-line">
          <div className="text-xs text-muted">{done ? "Summary sent" : "Deal clock"}</div>
          <div className="num text-3xl font-semibold text-leaf" aria-live="off">
            {done ? "✓ Done" : `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`}
          </div>
          <div className="text-xs text-muted">
            {done ? `in ${duration(s.cycle_seconds)}` : `left of the 2-hour window`} · {data.batch.mode === "save_money" ? "Save money" : "Close fast"}
          </div>
        </div>
        <div>
          <div className="flex justify-between text-sm">
            <span className="font-medium text-ink">
              {s.closed} of {s.total} closed
            </span>
            <span className="text-muted">{s.open} still in play</span>
          </div>
          <div className="mt-2 h-2.5 rounded-full bg-soft overflow-hidden flex" aria-hidden>
            <div className="bg-emerald-500" style={{ width: `${(s.confirmed / Math.max(1, s.total)) * 100}%` }} />
            <div className="bg-orange-400" style={{ width: `${(s.escalated / Math.max(1, s.total)) * 100}%` }} />
            <div className="bg-rose-300" style={{ width: `${(s.declined / Math.max(1, s.total)) * 100}%` }} />
            <div className="bg-zinc-300" style={{ width: `${(s.no_response / Math.max(1, s.total)) * 100}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-muted">
            <span>● <span className="text-emerald-700">{s.confirmed} confirmed</span></span>
            <span>● <span className="text-orange-700">{s.escalated} need you</span></span>
            <span>● <span className="text-rose-700">{s.declined} declined</span></span>
            <span>● {s.no_response} no response</span>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-sm">
            <span className="font-medium text-ink">Slots filled</span>
            <span className="num text-muted">
              {s.confirmed} / {target}
            </span>
          </div>
          <div className="mt-2 h-2.5 rounded-full bg-soft overflow-hidden" aria-hidden>
            <div className="h-full bg-leaf" style={{ width: `${Math.min(100, (s.confirmed / Math.max(1, target)) * 100)}%` }} />
          </div>
          <p className={`mt-1.5 text-xs ${behind ? "text-orange-700 font-medium" : "text-muted"}`}>
            {behind ? "Behind target: over half the window gone with under 60% confirmed or in play." : done ? "Campaign settled." : "On track."}
          </p>
        </div>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ board

function Board({ data, onSelect, selected }: { data: BatchData; onSelect: (uid: string) => void; selected: string | null }) {
  const now = useNow(5000);
  return (
    <Card title="Live board" action={<span className="text-xs text-muted">Click a row for the thread and the reasons</span>}>
      <div className="-mx-4 sm:-mx-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted border-b border-line">
              <th className="px-4 sm:px-5 py-2 font-medium">Invite</th>
              <th className="py-2 font-medium">Creator</th>
              <th className="py-2 font-medium">Status</th>
              <th className="py-2 font-medium text-right">Fee on the table</th>
              <th className="py-2 font-medium text-center">Rounds</th>
              <th className="px-4 sm:px-5 py-2 font-medium">Last event</th>
            </tr>
          </thead>
          <tbody>
            {data.invites.map((i) => {
              const last = [i.last_inbound_at, i.last_outbound_at, i.closed_at].filter(Boolean).sort().at(-1) ?? i.invited_at;
              const keen = i.reply_seconds !== null && i.reply_seconds <= KEEN_SECONDS;
              const fee = i.state === "CONFIRMED" ? i.final_fee : i.current_offer;
              return (
                <tr
                  key={i.uid}
                  tabIndex={0}
                  onClick={() => onSelect(i.uid)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(i.uid)}
                  className={`border-b border-line last:border-0 cursor-pointer hover:bg-soft ${selected === i.uid ? "bg-mint" : ""}`}
                >
                  <td className="px-4 sm:px-5 py-2.5 font-mono text-xs whitespace-nowrap">{i.invite_id}</td>
                  <td className="py-2.5">
                    <div className="font-medium text-ink">{i.creator_name}</div>
                    <div className="text-xs text-muted">
                      {i.niche}
                      {keen && <span className="ml-1.5 rounded bg-mint px-1.5 py-0.5 text-[10px] font-semibold text-leaf">KEEN</span>}
                    </div>
                  </td>
                  <td className="py-2.5">
                    <StateChip state={i.state} />
                  </td>
                  <td className={`py-2.5 text-right num ${i.state === "CONFIRMED" ? "font-semibold text-emerald-800" : ""}`}>{["DECLINED", "NO_RESPONSE"].includes(i.state) ? "–" : inr(fee)}</td>
                  <td className="py-2.5 text-center num text-muted">{i.rounds}</td>
                  <td className="px-4 sm:px-5 py-2.5 text-xs text-muted whitespace-nowrap">{ago(last, now)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function NeedsYou({ data, onSelect }: { data: BatchData; onSelect: (uid: string) => void }) {
  const esc = data.invites.filter((i) => i.state === "ESCALATED");
  return (
    <Card title={`Needs you (${esc.length})`}>
      {esc.length === 0 ? (
        <p className="text-sm text-muted">Nothing waiting on you. Anything outside the brief (exclusivity, ad reuse, extra asks) lands here and in an ESCALATION email.</p>
      ) : (
        <ul className="space-y-3">
          {esc.map((i) => {
            const d = [...data.decisions].reverse().find((x) => x.invite_uid === i.uid && x.to_state === "ESCALATED");
            const topics = (i.reason ?? "").split(",").filter(Boolean);
            return (
              <li key={i.uid} className="rounded-lg border border-orange-200 bg-orange-50/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs">{i.invite_id}</span>
                  <span className="font-medium text-ink">{i.creator_name}</span>
                  {topics.map((t) => (
                    <span key={t} className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-orange-800 ring-1 ring-orange-200">
                      {TOPIC_LABEL[t] ?? t}
                    </span>
                  ))}
                  <button onClick={() => onSelect(i.uid)} className="ml-auto text-xs font-medium text-leaf-2 underline">
                    Open thread
                  </button>
                </div>
                {d?.classifier?.justification_quote && <blockquote className="mt-2 border-l-2 border-orange-300 pl-3 text-sm italic text-ink">“{d.classifier.justification_quote}”</blockquote>}
                <p className="mt-1.5 text-xs text-muted">Nothing agreed or refused. Fee on the table: {inr(i.current_offer)}. Decide in the ESCALATION [{i.invite_id}] email.</p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ side panels

function Roi({ data }: { data: BatchData }) {
  const [minutes, setMinutes] = useState(25);
  const [overrun, setOverrun] = useState(2000);
  const s = data.stats;
  const hours = (s.handled_automatically * minutes) / 60;
  const leakage = Math.round(s.confirmed * 0.25 * overrun);
  return (
    <Card title="Return on this run">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Handled automatically" value={s.handled_automatically} />
        <Stat label="Manager touches" value={s.manager_touches} hint="escalations" />
        <Stat label="Deals above max" value={<span className="text-emerald-700">{s.deals_above_max}</span>} hint="enforced in code" />
        <Stat label="Cycle time" value={duration(s.cycle_seconds)} hint="upload → summary" />
        <Stat label="Negotiation savings" value={inr(s.negotiation_savings)} hint="ask − final, where positive" />
        <Stat label="Confirmed spend" value={inr(s.confirmed_spend)} hint={`standard: ${inr(s.standard_spend)}`} />
        <Stat label="Hours saved (est.)" value={hours.toFixed(1)} />
        <Stat label="Leakage avoided (est.)" value={inr(leakage)} hint="1 in 4 deals × overrun" />
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer select-none font-medium">Assumptions (editable)</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label>
            Minutes per creator today
            <input type="number" min={0} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 0)} className="mt-1 w-full rounded border border-line px-2 py-1 text-ink" />
          </label>
          <label>
            Avg overrun per deal (₹)
            <input type="number" min={0} value={overrun} onChange={(e) => setOverrun(Number(e.target.value) || 0)} className="mt-1 w-full rounded border border-line px-2 py-1 text-ink" />
          </label>
        </div>
        <p className="mt-2">These two numbers are assumptions, not measurements.</p>
      </details>
    </Card>
  );
}

function Drift({ data }: { data: BatchData }) {
  const s = data.stats;
  const share = s.asked_above_standard_share;
  return (
    <Card title="Fee drift">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Asked above standard" value={share === null ? "–" : `${Math.round(share * 100)}%`} hint="of creators in this run" />
        <Stat label="Avg ask vs standard" value={s.avg_ask_ratio === null ? "–" : `${s.avg_ask_ratio.toFixed(2)}×`} />
        <Stat label="Avg reply time" value={duration(s.avg_reply_seconds)} />
        <Stat label="Keen repliers" value={s.keen_count} hint="replied within 15 min" />
      </div>
      {share !== null && share >= 0.5 && <p className="mt-3 text-xs font-medium text-orange-700">Half or more asked above the fee on file. Consider updating standard fees for the next campaign.</p>}
    </Card>
  );
}

function DeclineReasons({ data }: { data: BatchData }) {
  const entries = Object.entries(data.stats.decline_reasons);
  return (
    <Card title="Why creators said no">
      {entries.length === 0 ? (
        <p className="text-sm text-muted">No declines yet.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {entries.map(([k, v]) => (
            <li key={k} className="flex justify-between">
              <span>{DECLINE_LABEL[k] ?? k}</span>
              <span className="num font-medium">{v}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

type ScoreRow = { email: string; name: string; niche: string; invites: number; replies: number; avg_reply_seconds: number | null; confirmed: number; declined: number; escalated: number; avg_ask_ratio: number | null; campaigns: number };

function Scorecard({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<ScoreRow[]>([]);
  useEffect(() => {
    getJson<{ creators: ScoreRow[] }>("/api/insights").then((r) => setRows(r.creators ?? [])).catch(() => undefined);
  }, [refreshKey]);
  if (!rows.length) return null;
  return (
    <Card title="Creator scorecard (all campaigns)">
      <div className="-mx-4 sm:-mx-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted border-b border-line">
              <th className="px-4 sm:px-5 py-2 font-medium">Creator</th>
              <th className="py-2 font-medium text-right">Invites</th>
              <th className="py-2 font-medium text-right">Avg reply</th>
              <th className="py-2 font-medium text-right">Accept rate</th>
              <th className="py-2 font-medium text-right">Avg ask vs std</th>
              <th className="px-4 sm:px-5 py-2 font-medium text-right">Escalations</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 15).map((r) => (
              <tr key={r.email} className="border-b border-line last:border-0">
                <td className="px-4 sm:px-5 py-2">
                  <span className="font-medium">{r.name ?? r.email}</span>
                  {r.campaigns > 1 && <span className="ml-1.5 rounded bg-soft px-1.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-line">REPEAT</span>}
                  <div className="text-xs text-muted">{r.niche}</div>
                </td>
                <td className="py-2 text-right num">{r.invites}</td>
                <td className="py-2 text-right num">{duration(r.avg_reply_seconds)}</td>
                <td className="py-2 text-right num">{r.invites ? `${Math.round((r.confirmed / r.invites) * 100)}%` : "–"}</td>
                <td className="py-2 text-right num">{r.avg_ask_ratio ? `${Number(r.avg_ask_ratio).toFixed(2)}×` : "–"}</td>
                <td className="px-4 sm:px-5 py-2 text-right num">{r.escalated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ drawer

function Drawer({ data, uid, onClose }: { data: BatchData; uid: string; onClose: () => void }) {
  const inv = data.invites.find((i) => i.uid === uid);
  const msgs = useMemo(() => data.messages.filter((m) => m.invite_uid === uid), [data.messages, uid]);
  const decs = useMemo(() => data.decisions.filter((d) => d.invite_uid === uid), [data.decisions, uid]);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!inv) return null;
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={`${inv.invite_id} details`}>
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <aside className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto bg-white shadow-xl border-l border-line">
        <div className="sticky top-0 bg-white border-b border-line px-5 py-3 flex items-center gap-3">
          <span className="font-mono text-xs">{inv.invite_id}</span>
          <span className="font-semibold">{inv.creator_name}</span>
          <StateChip state={inv.state} />
          <button ref={closeRef} onClick={onClose} className="ml-auto rounded-md px-2 py-1 text-sm text-muted hover:bg-soft" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="p-5 space-y-6">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Standard fee" value={inr(inv.standard_fee)} />
            <Stat label={inv.state === "CONFIRMED" ? "Final fee" : "On the table"} value={inr(inv.state === "CONFIRMED" ? inv.final_fee : inv.current_offer)} />
            <Stat label="Highest ask" value={inr(inv.highest_ask)} />
          </div>
          <section>
            <h3 className="text-sm font-semibold mb-2">Why, step by step</h3>
            <ol className="space-y-2">
              {decs.map((d) => (
                <li key={d.id} className="rounded-lg bg-soft p-3 text-sm">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-leaf ring-1 ring-line">{d.rule}</span>
                    <span>{RULE_TEXT[d.rule] ?? d.action}</span>
                    <span className="ml-auto">{new Date(d.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <p className="mt-1 text-ink">{d.explanation}</p>
                  {d.classifier?.justification_quote && <p className="mt-1 text-xs text-muted italic">Read from: “{d.classifier.justification_quote}”</p>}
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h3 className="text-sm font-semibold mb-2">Email thread</h3>
            <ol className="space-y-3">
              {msgs.map((m) => (
                <li key={m.id} className={`rounded-lg border p-3 text-sm ${m.direction === "IN" ? "border-sky-200 bg-sky-50/50 ml-6" : "border-line mr-6"}`}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="font-semibold text-ink">{m.direction === "IN" ? "Creator" : m.kind === "ESCALATION" ? "To manager" : "Glowleaf"}</span>
                    <span className="rounded bg-soft px-1.5 py-0.5 font-mono">{m.kind}</span>
                    {m.direction === "OUT" && <span className="rounded bg-soft px-1.5 py-0.5">{m.delivery}</span>}
                    {m.source && <span className="rounded bg-soft px-1.5 py-0.5">{m.source === "ai" ? "AI-drafted" : "template"}</span>}
                    <span className="ml-auto">{new Date(m.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-ink">{m.subject}</div>
                  <pre className="mt-1.5 whitespace-pre-wrap font-sans text-sm text-ink">{m.body_text ?? "(sending…)"}</pre>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </aside>
    </div>
  );
}
