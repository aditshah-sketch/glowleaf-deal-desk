export const metadata = { title: "How it works" };

const STAGES = ["1 Trigger", "2 Input", "3 Context", "4 Processing", "5 AI", "6 Output"];

type Cell = { n?: string; text: string; tone?: "ai" | "code" | "human" | "data" | "mail" };
const ROWS: { actor: string; role: string; cells: (Cell | null)[] }[] = [
  { actor: "Brand manager", role: "uploads, picks mode", cells: [{ n: "1", text: "Uploads Excel; picks Close fast or Save money", tone: "human" }, null, null, null, null, { text: "Reads ESCALATION emails and the one summary", tone: "human" }] },
  { actor: "Timer", role: "pinger · Actions schedule · daily Vercel Cron", cells: [{ text: "Tick: reminder due? two hours up?", tone: "code" }, null, null, null, null, null] },
  { actor: "Creator", role: "replies in own words", cells: [{ text: "Replies, or stays silent", tone: "human" }, null, null, null, null, { text: "Gets invite, counter, reminder, confirmation", tone: "mail" }] },
  { actor: "Vercel app", role: "Next.js UI, API, dashboard", cells: [null, { n: "2", text: "Reads both sheets or the reply; matches by [INV-ID]", tone: "code" }, { text: "Brief scope, tone, timing config", tone: "data" }, { text: "Validates file instantly (422 + error email)", tone: "code" }, null, { n: "9", text: "Dashboard: board, scorecard, fee drift, ROI", tone: "code" }] },
  { actor: "Neon Postgres", role: "state and history", cells: [null, { text: "Saves invites (PENDING)", tone: "data" }, { n: "3", text: "Standard fee, brief, thread, rounds, history. Max fee read by rules only, never sent to AI", tone: "data" }, null, null, { n: "7", text: "Saves status, decision log, reply speed, reason", tone: "data" }] },
  { actor: "Rules engine", role: "lib/engine · GitHub Actions worker", cells: [null, null, null, { n: "4·6", text: "Checks file, opt-out, closed invite. Decides fee cap, 3-round limit, mode. Output guard", tone: "code" }, null, null] },
  { actor: "Gemini", role: "reads and writes words only", cells: [null, null, null, null, { n: "5", text: "Drafts invite · classifies reply to JSON · writes reply wording", tone: "ai" }, null] },
  { actor: "Gmail (OAuth)", role: "email in and out", cells: [null, { text: "Inbox polled each tick for creator replies", tone: "mail" }, null, null, null, { n: "8", text: "Sends invite, reply, reminder, ESCALATION, summary", tone: "mail" }] },
  { actor: "Review gate", role: "brand manager", cells: [null, null, null, null, null, { text: "HUMAN GATE: decides exclusivity, ad reuse, anything outside the brief", tone: "human" }] },
];

const TONE: Record<string, string> = {
  ai: "bg-violet-50 ring-violet-200 text-violet-950",
  code: "bg-sky-50 ring-sky-200 text-sky-950",
  human: "bg-orange-50 ring-orange-200 text-orange-950",
  data: "bg-emerald-50 ring-emerald-200 text-emerald-950",
  mail: "bg-amber-50 ring-amber-200 text-amber-950",
};

const FLOWS = [
  { name: "A · Upload to invites", steps: ["Upload", "Read sheets", "Validate (bad file: stop, tell manager)", "Save to Neon", "Context", "Gemini drafts", "Guard", "Send"] },
  { name: "B · Reply loop", steps: ["Creator reply", "Gmail inbox poll / simulator", "Match [INV-ID]", "Context", "Gemini classifies", "Rules decide", "Gemini writes", "Guard", "Send + save"] },
  { name: "C · Timers and summary", steps: ["Tick", "Reminder (once)", "NO_RESPONSE", "Deadline sweep", "All closed?", "Summary, exactly once"] },
];

export default function Page() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">How it works</h1>
        <p className="text-sm text-muted">Upload once. Hear back once. Code owns money and status; the AI only reads and writes words.</p>
      </div>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          { h: "Person", t: "The Glowleaf brand manager. About four campaigns a month, 12–15 micro-creators each. Today she emails, reads and negotiates every creator herself." },
          { h: "Problem", t: "About nine days to lock a campaign, so launch windows are missed. One deal in four closes above the approved rate. No view of who is still being chased." },
          { h: "Promise", t: "She uploads one Excel file and hears back once, within two hours, with every creator confirmed or clearly accounted for. Nothing above a creator’s approved maximum ever closes." },
        ].map((p) => (
          <div key={p.h} className="rounded-xl border border-line bg-surface p-5 shadow-[var(--shadow-sm)]">
            <div className="text-xs font-semibold uppercase tracking-wider text-leaf-2">{p.h}</div>
            <p className="mt-2 text-sm text-ink">{p.t}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-lg font-semibold">Component map</h2>
        <p className="text-sm text-muted mb-3">One row per actor, one column per stage. Numbers follow the path from trigger to output.</p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-[var(--shadow-sm)]">
          <table className="min-w-[960px] w-full border-collapse text-xs">
            <thead>
              <tr className="bg-soft">
                <th className="p-2 text-left font-semibold w-40">Actor (role)</th>
                {STAGES.map((s) => (
                  <th key={s} className="p-2 text-left font-semibold">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.actor} className="border-t border-line align-top">
                  <th className="p-2 text-left">
                    <div className="font-semibold text-ink text-sm">{r.actor}</div>
                    <div className="font-normal text-muted">{r.role}</div>
                  </th>
                  {r.cells.map((c, i) => (
                    <td key={i} className={`p-1.5 ${i === 3 ? "border-l-2 border-dashed border-sky-200" : ""} ${i === 4 ? "border-l-2 border-r-2 border-dashed border-violet-200" : ""}`}>
                      {c && (
                        <div className={`rounded-md p-2 ring-1 ring-inset ${TONE[c.tone ?? "code"]}`}>
                          {c.n && <span className="mr-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-bold ring-1 ring-current/20">{c.n}</span>}
                          {c.text}
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted">
          {[
            ["code", "Plain code (checks, rules, guard)"],
            ["ai", "AI (words only)"],
            ["data", "Data and context"],
            ["mail", "Email"],
            ["human", "Person / human gate"],
          ].map(([t, l]) => (
            <span key={t} className="flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded ring-1 ring-inset ${TONE[t]}`} />
              {l}
            </span>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Three flows, one chain</h2>
        {FLOWS.map((f) => (
          <div key={f.name} className="rounded-xl border border-line bg-surface p-4 shadow-[var(--shadow-sm)]">
            <div className="text-sm font-semibold mb-2">{f.name}</div>
            <ol className="flex flex-wrap items-center gap-1.5 text-xs">
              {f.steps.map((s, i) => (
                <li key={s} className="flex items-center gap-1.5">
                  <span className="rounded-md bg-soft px-2 py-1 ring-1 ring-line">{s}</span>
                  {i < f.steps.length - 1 && <span aria-hidden className="text-muted">→</span>}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-[var(--shadow-sm)]">
          <h2 className="text-sm font-semibold">Money rules (code, not AI)</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-ink list-disc pl-5">
            <li>Offer the standard fee first.</li>
            <li>An ask up to the approved maximum is agreed.</li>
            <li>Above the maximum: offer the maximum once. Still more: a polite no.</li>
            <li>A deal exists only after a clear yes to a specific fee.</li>
            <li>Every fee in every email is passed in by code and checked by the guard.</li>
          </ul>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5 shadow-[var(--shadow-sm)]">
          <h2 className="text-sm font-semibold">How a brand manager thinks</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-ink list-disc pl-5">
            <li>Close fast by default; Save money tries one in-between counter, only for keen creators.</li>
            <li>A clear yes is final. Never reopen a price.</li>
            <li>Three rounds is the outer limit; the stricter one-counter rule still applies.</li>
            <li>Reply speed is a hint, never a limit.</li>
            <li>Every no gets a reason, so the next campaign is better priced.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
