"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronLeft, Download, FileSpreadsheet, Gauge, Loader2, PiggyBank, Rocket, Upload, X } from "lucide-react";
import { Badge, Button, Card, PageHeader, cx } from "./ui";

type Err = { code: string; sheet: string | null; row: number | null; message: string; invite_id?: string; column?: string };
type Summary = { creators: number; invites: number; invite_ids: string[]; managers: string[] };

const FIX: Record<string, string> = {
  MISSING_SHEET: "Add both sheets, named exactly Creators and Invitations.",
  MISSING_COLUMN: "Use the column headers from the template.",
  EMPTY_SHEET: "Add at least one row under the header.",
  UNKNOWN_CREATOR: "Every invitation’s creator_id must exist on the Creators sheet.",
  CREATOR_NO_EMAIL: "Add an email for every creator.",
  INVALID_EMAIL: "Check the email for typos (it needs an @ and a domain).",
  NO_MANAGER_EMAIL: "Add the brand manager’s email on every invitation.",
  INVALID_MANAGER_EMAIL: "Check the manager email for typos.",
  DUPLICATE_INVITE_ID: "Each invite_id must be unique.",
  DUPLICATE_CREATOR_ID: "Each creator_id must be unique.",
  INVALID_FEE: "Fees must be positive numbers (₹ and commas are fine).",
  MAX_BELOW_STANDARD: "The approved max fee must be at least the standard fee.",
  MISSING_REQUIRED_FIELD: "Fill in campaign, deliverables and posting deadline.",
  BAD_FILE: "Re-save the file as .xlsx from Excel or Google Sheets.",
  UNSUPPORTED_TYPE: "Upload an Excel .xlsx file.",
  FILE_TOO_LARGE: "Keep the file under 2 MB.",
};

const STEPS = ["Upload roster", "Negotiation", "Review & launch"];

export default function NewCampaign() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [checking, setChecking] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [errors, setErrors] = useState<Err[] | null>(null);
  const [mode, setMode] = useState<"close_fast" | "save_money">("close_fast");
  const [slots, setSlots] = useState("");
  const [email, setEmail] = useState("");
  const [launching, setLaunching] = useState(false);
  const [launchErr, setLaunchErr] = useState<Err[] | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const pick = async (f: File | null) => {
    setFile(f);
    setSummary(null);
    setErrors(null);
    setLaunchErr(null);
    if (!f) return;
    setChecking(true);
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/validate", { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok) setSummary(j.summary);
      else setErrors(j.errors ?? [{ code: "BAD_FILE", sheet: null, row: null, message: "The file could not be checked." }]);
    } catch {
      setErrors([{ code: "NETWORK", sheet: null, row: null, message: "Could not reach the server. Please try again." }]);
    } finally {
      setChecking(false);
    }
  };

  const launch = async () => {
    if (!file) return;
    setLaunching(true);
    setLaunchErr(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mode", mode);
    if (slots) fd.append("target_slots", slots);
    if (email.trim()) fd.append("uploader_email", email.trim());
    try {
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok) router.push(`/campaigns/${j.batch_id}`);
      else setLaunchErr(j.errors ?? []);
    } catch {
      setLaunchErr([{ code: "NETWORK", sheet: null, row: null, message: "Could not reach the server. Nothing was sent." }]);
    } finally {
      setLaunching(false);
    }
  };

  const grouped = (errors ?? launchErr ?? []).reduce<Record<string, Err[]>>((a, e) => {
    const k = e.sheet ?? "File";
    (a[k] ??= []).push(e);
    return a;
  }, {});

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/campaigns" className="inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> Campaigns
      </Link>
      <PageHeader title="New campaign" description="Three steps. Nothing is emailed until you press Launch." />

      <ol className="grid grid-cols-3 gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className="flex items-center gap-2">
            <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold", i < step ? "bg-leaf-700 text-white" : i === step ? "bg-leaf-100 text-leaf-800 ring-2 ring-leaf-500" : "bg-zinc-100 text-subtle")}>
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={cx("text-[13px] font-medium", i === step ? "text-ink" : "text-muted")}>{s}</span>
            {i < STEPS.length - 1 && <span aria-hidden className="mx-1 hidden h-px flex-1 bg-line sm:block" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card title="Upload the roster" subtitle="Excel file with two sheets: Creators and Invitations." action={<a href="/api/template" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-leaf-700 hover:underline"><Download className="h-3.5 w-3.5" /> Template</a>}>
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
            className={cx("flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition", drag ? "border-leaf-500 bg-leaf-50" : "border-line-strong bg-surface-2")}
          >
            {file ? (
              <div className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2 ring-1 ring-line">
                <FileSpreadsheet className="h-5 w-5 text-leaf-700" />
                <span className="text-[13.5px] font-medium">{file.name}</span>
                <span className="text-[12px] text-muted">{(file.size / 1024).toFixed(0)} KB</span>
                <button
                  aria-label="Remove file"
                  onClick={() => {
                    pick(null);
                    if (input.current) input.current.value = "";
                  }}
                  className="rounded p-1 text-subtle hover:bg-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-surface text-leaf-700 ring-1 ring-line">
                  <Upload className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[14px] font-medium">Drag and drop your .xlsx here</p>
                  <p className="text-[12.5px] text-muted">or choose a file · up to 2 MB</p>
                </div>
              </>
            )}
            <label className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-surface px-3.5 text-sm font-medium ring-1 ring-inset ring-line-strong hover:bg-zinc-50">
              {file ? "Choose another file" : "Choose file"}
              <input ref={input} type="file" accept=".xlsx,.xls,.xlsm" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            </label>
          </div>

          <div aria-live="polite" className="mt-4">
            {checking && (
              <p className="flex items-center gap-2 text-[13px] text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking every row…
              </p>
            )}
            {summary && (
              <div className="fade-up rounded-xl bg-leaf-50 p-4 ring-1 ring-inset ring-leaf-200">
                <p className="flex items-center gap-2 text-[14px] font-semibold text-leaf-800">
                  <Check className="h-4 w-4" /> {summary.invites} creator{summary.invites === 1 ? "" : "s"} ready to invite
                </p>
                <p className="mt-1 text-[12.5px] text-leaf-800/80">
                  {summary.creators} creators on the list · reports go to {summary.managers.join(", ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {summary.invite_ids.slice(0, 20).map((id) => (
                    <Badge key={id} tone="leaf" className="font-mono">
                      {id}
                    </Badge>
                  ))}
                  {summary.invite_ids.length > 20 && <Badge>+{summary.invite_ids.length - 20}</Badge>}
                </div>
              </div>
            )}
            {errors && <ErrorList grouped={grouped} count={errors.length} />}
          </div>

          <div className="mt-5 flex justify-end">
            <Button variant="primary" disabled={!summary} onClick={() => setStep(1)}>
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card title="How should we negotiate?" subtitle="Both styles never go above a creator’s approved maximum.">
          <div role="radiogroup" aria-label="Negotiation style" className="grid gap-3 sm:grid-cols-2">
            {(
              [
                { v: "close_fast", icon: Gauge, t: "Close fast", d: "Agree any ask within the approved fee. Fastest way to fill the campaign.", tag: "Recommended" },
                { v: "save_money", icon: PiggyBank, t: "Save money", d: "For creators who reply quickly, try one in-between counter before agreeing.", tag: null },
              ] as const
            ).map((o) => (
              <button
                key={o.v}
                role="radio"
                aria-checked={mode === o.v}
                onClick={() => setMode(o.v)}
                className={cx("rounded-xl p-4 text-left ring-1 transition", mode === o.v ? "bg-leaf-50 ring-2 ring-leaf-500" : "bg-surface ring-line hover:bg-surface-2")}
              >
                <div className="flex items-center justify-between">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-surface text-leaf-700 ring-1 ring-line">
                    <o.icon className="h-4 w-4" />
                  </span>
                  {o.tag && <Badge tone="leaf">{o.tag}</Badge>}
                </div>
                <div className="mt-3 text-[14px] font-semibold">{o.t}</div>
                <p className="mt-1 text-[12.5px] text-muted">{o.d}</p>
              </button>
            ))}
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-[12.5px] font-medium text-ink-2">
              Creators needed <span className="font-normal text-subtle">(optional)</span>
              <input value={slots} onChange={(e) => setSlots(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={summary ? String(summary.invites) : "12"} className="mt-1.5 h-9 w-full rounded-lg border border-line px-3 text-[13.5px] outline-none focus:border-leaf-500" />
              <span className="mt-1 block text-[11.5px] font-normal text-muted">We warn you if confirmations fall behind.</span>
            </label>
            <label className="text-[12.5px] font-medium text-ink-2">
              Also send the summary to <span className="font-normal text-subtle">(optional)</span>
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="you@glowleaf.in" className="mt-1.5 h-9 w-full rounded-lg border border-line px-3 text-[13.5px] outline-none focus:border-leaf-500" />
              <span className="mt-1 block text-[11.5px] font-normal text-muted">Managers on the sheet always get it.</span>
            </label>
          </div>
          <div className="mt-6 flex justify-between">
            <Button variant="ghost" onClick={() => setStep(0)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button variant="primary" onClick={() => setStep(2)}>
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {step === 2 && summary && (
        <Card title="Review and launch" subtitle="When you launch, every creator gets their invitation right away.">
          <dl className="divide-y divide-line rounded-xl ring-1 ring-line">
            {[
              ["Roster", file?.name ?? "–"],
              ["Creators to invite", String(summary.invites)],
              ["Negotiation", mode === "save_money" ? "Save money (one in-between counter for keen creators)" : "Close fast (agree within approved fee)"],
              ["Slots needed", slots || "All invited"],
              ["Summary to", [...summary.managers, ...(email.trim() ? [email.trim()] : [])].join(", ")],
              ["Timeline", "One reminder after 45 min of silence · summary within 2 hours"],
            ].map(([k, v]) => (
              <div key={k} className="grid grid-cols-[160px_1fr] gap-3 px-4 py-3 text-[13px]">
                <dt className="text-muted">{k}</dt>
                <dd className="font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-4 space-y-1.5 text-[12.5px] text-muted">
            <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 text-leaf-600" /> Every creator is offered their standard fee first.</li>
            <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 text-leaf-600" /> Nothing above a creator’s approved maximum can close.</li>
            <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 text-leaf-600" /> Exclusivity, ad reuse and other extra asks come to you.</li>
          </ul>
          {launchErr && <div className="mt-4"><ErrorList grouped={grouped} count={launchErr.length} /></div>}
          <div className="mt-6 flex justify-between">
            <Button variant="ghost" onClick={() => setStep(1)} disabled={launching}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button variant="primary" size="lg" onClick={launch} disabled={launching}>
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              {launching ? "Sending invitations…" : `Launch · invite ${summary.invites}`}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function ErrorList({ grouped, count }: { grouped: Record<string, Err[]>; count: number }) {
  return (
    <div role="alert" className="fade-up rounded-xl border border-rose-200 bg-rose-50/60 p-4">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-rose-900">
        <AlertTriangle className="h-4 w-4" /> {count} problem{count === 1 ? "" : "s"} to fix. Nothing was sent to any creator.
      </p>
      <div className="mt-3 space-y-3">
        {Object.entries(grouped).map(([sheet, list]) => (
          <div key={sheet}>
            <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-wider text-rose-800/70">{sheet}</div>
            <ul className="space-y-1.5">
              {list.map((e, i) => (
                <li key={i} className="rounded-lg bg-surface px-3 py-2 text-[13px] ring-1 ring-rose-100">
                  <div className="flex flex-wrap items-center gap-2">
                    {e.row && <Badge tone="rose">Row {e.row}</Badge>}
                    <span className="text-ink">{e.message}</span>
                  </div>
                  {FIX[e.code] && <p className="mt-1 text-[12px] text-muted">How to fix: {FIX[e.code]}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
