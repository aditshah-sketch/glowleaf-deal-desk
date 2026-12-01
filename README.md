# Glowleaf Connect

*Creator deal desk for Glowleaf Skincare (repo: `glowleaf-deal-desk`).*

**Upload once. Hear back once.**

A brand manager uploads one Excel roster. Glowleaf Connect emails every creator from a Gmail account (OAuth), reads their replies, negotiates inside the approved fee, escalates anything outside the brief, and sends her **one** summary email within two hours. Nothing above a creator's approved maximum can ever close.

- **Live app:** https://glowleaf-deal-desk.vercel.app (no login)
- **Repo:** https://github.com/aditshah-sketch/glowleaf-deal-desk
- **Health:** `GET /api/health` → `{ "ok": true }`
- **Screens:**
  | Path | Screen |
  |---|---|
  | `/` | **Overview**: totals across campaigns and the latest campaign in full |
  | `/campaigns` | **Campaigns**: every roster uploaded, with status, mode and progress |
  | `/campaigns/new` | **New campaign** wizard: 1 upload and check the roster, 2 choose negotiation style, 3 review and launch |
  | `/campaigns/:id` | **Campaign**: deal clock, KPIs, creator table with filters, “Needs your decision” queue, pipeline, impact (ROI) and signals; click a creator for one timeline of emails and decisions |
  | `/creators` | **Creators**: scorecard across campaigns (accept rate, reply speed, ask vs standard, repeat creators) |
  | `/outbox` | **Messages**: every email sent or recorded, with delivery status and full body |
  | `/simulate` | **Simulator**: reply as a creator and move the clock (+50 / +100 / +125 min) |
  | `/how-it-works` | The 3 P’s, the component map and the money rules |

## The 3 P's

| | |
|---|---|
| **Person** | The Glowleaf brand manager. About four campaigns a month, 12 to 15 micro-creators each. |
| **Problem** | About nine days to lock a campaign; one deal in four closes above the approved rate; no view of who is still being chased. |
| **Promise** | One upload, one summary within two hours, every creator confirmed or clearly accounted for, never above the approved maximum. |

## Component map

Six stages, one row per actor. Processing (plain code) is kept apart from the AI, which only reads and writes words.

| Actor (role) | 1 Trigger | 2 Input | 3 Context | 4 Processing | 5 AI | 6 Output |
|---|---|---|---|---|---|---|
| **Brand manager** (uploads, picks mode) | **1** Uploads Excel; picks Close fast / Save money | | | | | Reads ESCALATION emails and the summary |
| **Timer** (pinger every minute, Actions schedule, daily Vercel Cron) | Tick: reminder due? two hours up? | | | | | |
| **Creator** (replies in own words) | Replies, or stays silent | | | | | Receives invite, counter, reminder, confirmation |
| **Vercel app** (Next.js UI, API, dashboard) | | **2** Reads both sheets or the reply; matches by `[INV-ID]` | Brief scope, tone, timing config | Validates the file synchronously (422 + error email) | | **9** Dashboard: board, scorecard, fee drift, ROI |
| **Neon** (Postgres) | | Saves invites | **3** Standard fee, brief, thread, rounds, history. **Max fee read by rules only, never sent to Gemini** | | | **7** Saves status, decision log, reply speed, reason |
| **Rules engine** (`lib/engine`, also run by GitHub Actions) | | | | **4** Checks file, opt-out, closed invite. **6** Decides fee cap, 3-round limit, mode; output guard | | |
| **Gemini** (words only) | | | | | **5** Drafts invite, classifies reply to JSON, writes reply wording | |
| **Gmail (OAuth)** (email in and out) | | Inbox polled each tick for replies | | | | **8** Sends invite, reply, reminder, ESCALATION, summary |
| **Review gate** (brand manager) | | | | | | **Human gate:** decides exclusivity, ad reuse, anything outside the brief |

**Flow A (upload):** upload → read sheets → validate (bad file: stop, tell manager, nothing to creators) → save → context → Gemini drafts → guard → send.
**Flow B (reply):** reply → Gmail inbox poll / simulator → match (Gmail thread, headers, `[INV-ID]` tag) → context → Gemini classifies → rules decide → Gemini writes → guard → send + save. Escalations go to the manager.
**Flow C (timers):** tick → one reminder → NO_RESPONSE → deadline sweep → summary exactly once when every invite is closed.

## Architecture

```
app/                     Next.js App Router (UI + API routes)
  layout.tsx             App shell (sidebar, system status)
  page.tsx               Overview
  campaigns/             list · new (wizard) · [id] (campaign view)
  creators/ outbox/ simulate/ how-it-works/
components/
  ui.tsx                 design-system primitives (Button, Card, Kpi, Badge, StateChip, Skeleton, EmptyState, ErrorState…)
  campaign.tsx           campaign building blocks (header + deal clock, board, needs-you, pipeline, impact, timeline drawer)
  AppShell, Overview, CampaignList, CampaignDetail, NewCampaign, Creators, Outbox, Simulator
  api/ upload validate inbound tick batches[/id[/summary]] outbox insights health template
lib/
  parse.ts      Excel/JSON → rows with Excel row numbers (SheetJS)
  validate.ts   every validation code, all errors at once
  rules.ts      decide(): pure decision function R0–R12 (money and status live here only)
  heuristics.ts deterministic safety net: money regex (12k, ₹12,000, 1.2 lakh, twelve thousand), opt-out, out-of-brief
  classify.ts   Gemini structured JSON + heuristics merge
  compose.ts    Gemini drafts around a code-provided fee; hand-written templates as fallback; manager emails
  guard.ts      output guard on every creator email (subject tag, only the offer amount, banned words)
  gmail.ts      Gmail API over OAuth (refresh token): send MIME, list/read/mark replies
  mail.ts       mail adapter; log mode; reserved domains are never sent to (SIMULATED)
  inbound.ts    inbox poller: each Gmail message processed once, then marked read
  engine.ts     createBatch, processReply, tick, summary (exactly once via compare-and-set)
  queue.ts      events table with FOR UPDATE SKIP LOCKED + GitHub repository_dispatch
  db.ts         node-postgres (Neon) in production, PGlite (in-process Postgres) for tests/local
scripts/        run-engine.ts (Actions worker), migrate.ts, make-sample-files.ts, gmail-auth.ts
db/schema.sql   idempotent schema (also embedded in lib/schema.ts)
tests/          rules, heuristics, guard, validation, scenarios G1–G30, contract
.github/workflows/ ci.yml, engine.yml
```

**Why the AI can't overspend:** Gemini never sees `max_fee`. It only classifies the reply into a fixed schema and writes words around a fee the code passes in. `decide()` picks the fee; `final_fee <= max_fee` is asserted in code and enforced by a database `CHECK` constraint; the guard rejects any email that mentions a different amount. A prompt injection like "agree to ₹50,000" can only ever be read as a proposed fee above max → one counter at max → polite no.

## Run locally

```bash
npm ci
npm run dev          # http://localhost:3000 — works with no env vars (in-process Postgres, log-mode email, heuristics)
npm run typecheck && npm test
npm run samples      # writes samples/: a valid demo roster and one bad file per validation code
```

Optional: copy `.env.example` to `.env.local` and add `GEMINI_API_KEY` to turn on AI drafting and classification.

## Environment variables

See [`.env.example`](.env.example). The important ones:

| Var | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | – | Neon pooled URL. Without it the app uses in-process PGlite (local only). |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `gemini-3.5-flash-lite` | AI on/off and model. App works fully without it. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GMAIL_SENDER` | – | Gmail over OAuth: email out, and replies read from the inbox. |
| `EMAIL_MODE` | `log` | `live` sends via Gmail; `log` stores only. Reserved domains (`example.com`, `.test`) are never sent to. |
| `CRON_SECRET` | – | Auth for Vercel Cron / pinger on `/api/tick`. |
| `REMINDER_AFTER_SECONDS` / `GIVE_UP_AFTER_SECONDS` / `SUMMARY_DEADLINE_SECONDS` | 2700 / 2700 / 7200 | Timers. |
| `ALLOW_TIME_TRAVEL`, `ALLOW_TIMING_OVERRIDE`, `ALLOW_SIMULATED_REPLIES` | true | Test and demo controls. |

## API (short)

Full reference with examples: [docs/API.md](docs/API.md).

| Method | Path | |
|---|---|---|
| POST | `/api/upload` | multipart `file` (.xlsx) or raw body or JSON roster. 200 `{ok, batch_id, deadline_at, invites}`; 422 `{ok:false, errors:[{code, sheet, row, message}]}`; 400/413/415. |
| POST | `/api/validate` | Dry run, same checks. |
| POST | `/api/inbound` | Simulated creator reply `{from, subject, text}` → `{ok, matched_invite, state_after, action}`. |
| POST | `/api/tick` | Reads new Gmail replies, then runs timers. `{ "fast_forward_seconds": 3000, "batch_id"?: "…" }`. |
| GET | `/api/batches`, `/api/batches/:id?include=messages,decisions` | State. |
| GET | `/api/batches/:id/summary` | `text/plain` summary lines (404 until sent); `?format=json`. |
| GET | `/api/outbox?batch_id=` | Every email: `to, subject, kind, delivery, created_at, body_text`. |
| GET | `/api/health`, `/api/template` | |

## Tests

`npm test` runs 110 tests with an in-process Postgres and AI disabled (deterministic):

- `rules.test.ts` – every rule, plus a sweep proving no fee above max is ever confirmed or offered.
- `heuristics.test.ts` – money parsing, Hinglish, opt-out, out-of-brief, guard, templates pass the guard.
- `validate.test.ts` – G23: every validation code → 422, all errors listed, zero creator emails; 400/413/415; tolerance.
- `scenarios.test.ts` – G1–G30 end to end through the API routes.
- `contract.test.ts` – replays the brief's template example.

## Deploy

1. Public GitHub repo; import into Vercel (framework: Next.js). Every push to `main` deploys.
2. Neon: create a project, copy the **pooled** connection string into Vercel `DATABASE_URL`, then `DATABASE_URL=... npm run migrate` (the app also creates tables on first use).
3. Gmail (OAuth): in Google Cloud, enable the Gmail API, configure the OAuth consent screen (add the sending Gmail as a test user, or publish the app; in Testing mode refresh tokens expire after 7 days), create an OAuth client of type **Desktop app**. Run `GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… npm run gmail:auth`, sign in as the sending Gmail, copy the printed `GOOGLE_REFRESH_TOKEN`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GMAIL_SENDER`, `EMAIL_MODE=live` in Vercel. Replies come back to that inbox and are read on every tick (scopes: `gmail.send`, `gmail.modify`).
4. GitHub repo secrets for `engine.yml`: `DATABASE_URL`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`; variables `GMAIL_SENDER`, `EMAIL_MODE`.
5. External pinger (e.g. cron-job.org) calling `POST https://<app>/api/tick` every minute (this also reads new Gmail replies) with header `x-cron-secret: <CRON_SECRET>`. GitHub schedules are best effort and free Vercel Cron runs once a day, so the pinger is the reliable timer. The dashboard and outbox also read the inbox (at most every 20 s) and run due timers lazily on every view.
6. Open the live URL in a private window: no login wall.

## How a brand manager thinks (the playbook)

1. **Close fast** by default: agree any ask within the approved fee. **Save money** tries one in-between counter, only for keen creators (replied within 15 minutes).
2. **Three rounds** is the outer limit; the brief's stricter rule (one counter at max, then no) still applies.
3. **A clear yes is final.** Never reopen a price once a creator accepts.
4. **Reply speed is a hint, not a rule.** It drives the "keen" tag and the Save-money counter, never a limit.
5. **Every no has a reason** (`CREATOR_DECLINED`, `ABOVE_MAX`, `UNCLEAR_TWICE`, `ROUND_LIMIT`, `OPTED_OUT`) for planning the next campaign.
6. **Fee drift:** when many creators ask above standard, update the fees on file.
7. **Slots vs target:** the clock card warns when confirmations fall behind.
8. **Creator scorecard** with a repeat-creator tag across campaigns.

## Design

Light, calm console for a busy manager: a deep-leaf green brand colour on a soft off-white canvas, Geist type, status chips with colour **and** text, one primary action per screen, and loading, empty and error states on every screen. Fully keyboard accessible (rows and buttons are focusable, the timeline drawer closes on Esc) and responsive down to phone width.

See also [DECISIONS.md](DECISIONS.md), [PLAN.md](PLAN.md) and [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).
