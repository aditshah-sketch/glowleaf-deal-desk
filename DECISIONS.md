# Decisions

Every judgement call, with the reason. Defaults always keep the brief's behaviour.

## Open items (brief is silent)

| Topic | Decision | Why |
|---|---|---|
| `STRICT_CREATOR_EMAIL` | **true**: any creator row without an email is an error, even if not invited. | The brief lists "a creator with no email" as a bad file, without limiting it to invited creators. `false` reports only invited creators. |
| Holding note on escalation | **off** (`SEND_HOLDING_NOTE=false`). | The brief says neither agree nor refuse. Silence is the safest reading; turning it on sends one neutral note. |
| Summary recipients when invites name different managers | **One** email addressed to all distinct manager emails (plus the uploader email if given). | "She gets one email." One email, several recipients, keeps that true. |
| Escalated invites in the summary | `ESCALATED` with fee `-`. | Matches the brief's example line. |
| Invites still open at the 2-hour mark | `NO_RESPONSE` (rule R15). | The summary must go within two hours with every creator accounted for. |
| Reminder timing | 45 min of silence → one reminder; 45 min more → `NO_RESPONSE`. | Fits both inside the two-hour window with room to spare. Env-configurable. |
| Clarification counts | One clarification per invite, ever. | B6 says "ask once". |
| Opt-out scope | Invite and batch only (`GLOBAL_SUPPRESSION=false`). | Automated tests reuse creators across batches. `true` suppresses across batches. |

## Engineering

| Decision | Why |
|---|---|
| **Next.js 16 on Vercel, Neon Postgres, Gmail (OAuth), Gemini** | As specified, except email: the team chose Gmail with OAuth instead of Resend. |
| **Gmail inbound by polling** | Gmail push needs Google Cloud Pub/Sub; polling `in:inbox is:unread -from:me` on every tick (pinger each minute, Actions worker, throttled dashboard views) is simpler and fast enough for a 2-hour window. Each Gmail message id goes into `processed_webhooks` before processing (exactly once), is removed again on failure (retry next poll), and is marked read afterwards. |
| **Gmail threading** | Replies are sent in the same Gmail `threadId`, with `In-Reply-To`/`References`; the real `Message-ID` is read back after sending because Gmail may rewrite it. Incoming replies match by Gmail thread first. |
| **OAuth refresh token** | Obtained once with `npm run gmail:auth` (loopback flow, Desktop client). Scopes `gmail.send` + `gmail.modify` (read and mark as read). No login in the app itself. In Testing mode Google expires refresh tokens after 7 days: publish the consent screen or re-run before the demo/grading. |
| **node-postgres** for Neon (pooled URL); **PGlite** (in-process Postgres) when `DATABASE_URL` is unset | One SQL dialect everywhere. Tests and a fresh clone run with zero setup. |
| **Hybrid processing** | API routes process inline (instant results for automated tests) and nudge the GitHub Actions worker via `repository_dispatch`; the worker drains leftover queue items and runs timers. Same `lib/engine` module in both. |
| **Outbox pattern** | Status changes and "email to send" rows commit in one transaction; delivery claims each row with compare-and-set (`QUEUED → SENDING`), so no email is sent twice even under concurrent calls. Stuck rows are retried by the next tick (with templates). |
| **Summary exactly once** | `UPDATE batches SET summary_sent_at=… WHERE summary_sent_at IS NULL AND no open invites RETURNING` — only one caller can win. |
| **Lazy timers** | `GET /api/batches/:id` and `GET /api/outbox?batch_id=` run due timers for that batch. Even with no pinger, anyone watching sees reminders and the summary on time. |
| **Max fee defence in depth** | (1) Gemini never receives it; (2) `decide()` asserts every confirmed/offered fee ≤ max and escalates if not; (3) engine re-checks before saving; (4) DB `CHECK (final_fee <= max_fee)`; (5) guard rejects any email amount other than the offer or above max. |
| **max_fee never leaves the server** | API responses omit it. The ROI panel's "deals above max" is computed server-side. |
| **Gemini model** | `gemini-3.5-flash-lite` primary, `gemini-flash-lite-latest` fallback. Fast (≈1 s) and higher free-tier quota; `gemini-3.5-flash` hit 429 quota limits during testing. |
| **Timeouts** | Classification 15 s + one retry on the fallback model (as specified). Drafting 9 s, then a second attempt only if the guard rejected the first draft; then the template. Keeps a 15-creator upload well inside the function limit. |
| **Heuristics merge** | Gemini output is validated with zod; heuristics add missed out-of-brief topics and opt-outs, fill a missing fee, and turn "yes" + a different number into a proposal (a deal needs a clear yes to a specific fee). |
| **Out-of-brief net** adds the specific topic it detected (e.g. `EXCLUSIVITY`), not only `OTHER_NOT_IN_BRIEF` | More useful in the ESCALATION email; still non-empty, so R2 fires either way. |
| **Live sending open to all addresses** | Decided 2026-12-01 after the Gmail round trip was verified: `LIVE_SEND_ALLOWLIST` is empty in production. Reserved test domains are still never sent to. Set the allowlist again to restrict live sending. |
| **Reserved domains never sent** | `example.com/.org/.net`, `.test`, `.example`, `.invalid`, `.localhost` → `SIMULATED`. Default `EMAIL_MODE=log`. |
| **Input formats** | `/api/upload` accepts multipart (field `file`, or any file field), a raw xlsx body, `{file_base64}` JSON, or a JSON roster `{creators:[…], invitations:[…]}`. The official test format is not yet known; this covers the likely shapes. |
| **Error statuses** | 400 no file / bad JSON, 413 > 2 MB, 415 not a spreadsheet, 422 validation (all errors at once), 503 JSON for unexpected server faults. Never an HTML 500. |
| **Time travel without secret, test campaigns only** | `ALLOW_TIME_TRAVEL=true` and `TIME_TRAVEL_REQUIRES_SECRET=false` so the public Simulator works without a login. Since 2026-12-11 a fast-forward only moves a campaign whose creator, manager and uploader addresses are **all** test addresses (example.com, .test …); otherwise `/api/tick` returns 403 `TIME_TRAVEL_REAL_RECIPIENTS` and the Simulator disables its clock buttons. A fast-forward without `batch_id` moves only test-only campaigns. Callers with `x-cron-secret` can still fast-forward anything. Reason: a trial with a real creator was skipped ahead, which sent her a reminder after ~25 minutes instead of 45. |
| **Matching replies** | `invite_uid` (simulator) → `In-Reply-To`/`References` → `[INV-xxx]` tag + sender (+ `batch_id` if given), preferring the most recent open invite → sender with exactly one open invite → stored as unmatched. |
| **Save money counter** | `mid = round_to_100(standard + (ask − standard) / 2)`, only when the creator is keen (reply within `KEEN_SECONDS` of our last email, or a fast history) and only once. |
| **Logs** | Only IDs, states, rule codes and error class names. No emails, fees or bodies (Action logs of a public repo are public). |
