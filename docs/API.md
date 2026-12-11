# API

Base URL: the Vercel deployment. All responses are JSON unless noted. Errors: HTTP 4xx with `{ "ok": false, "errors": [ { "code", "sheet", "row", "message", ... } ] }`. Unexpected server faults return JSON 503, never an HTML page.

## POST /api/upload

Starts a campaign run. Invites go out immediately (inline).

Input (any of):
- `multipart/form-data` with field `file` (.xlsx). Optional fields: `mode` (`close_fast` default | `save_money`), `uploader_email`, `target_slots`, `reminder_after_seconds`, `give_up_after_seconds`, `deadline_seconds`.
- Raw xlsx body (`application/octet-stream` or the xlsx mime type). Options as query string.
- JSON `{ "file_base64": "...", "filename": "roster.xlsx", "mode": "..." }`.
- JSON roster `{ "creators": [ {creator_id, name, email, niche, standard_fee, max_fee} ], "invitations": [ {invite_id, creator_id, campaign, deliverables, post_deadline, manager_email} ] }`.

```bash
curl -F file=@Glowleaf_Input_Template.xlsx -F mode=close_fast https://<app>/api/upload
```

200:
```json
{ "ok": true, "batch_id": "7f67d81e-…", "mode": "close_fast", "deadline_at": "2026-12-01T10:30:51.125Z",
  "invites": [ { "invite_id": "INV-001", "creator_id": "C001", "state": "INVITED" } ] }
```

422 (nothing is sent to creators; the manager gets "Glowleaf upload problem: nothing was sent" if an email is known):
```json
{ "ok": false, "manager_notified": true, "creators_emailed": 0,
  "errors": [ { "code": "UNKNOWN_CREATOR", "sheet": "Invitations", "row": 4, "invite_id": "INV-009", "creator_id": "C999",
                "message": "Invite INV-009 is for creator C999, who is not on the Creators sheet." } ] }
```

Codes: `BAD_FILE`, `MISSING_SHEET`, `MISSING_COLUMN`, `EMPTY_SHEET`, `UNKNOWN_CREATOR`, `CREATOR_NO_EMAIL`, `INVALID_EMAIL`, `NO_MANAGER_EMAIL`, `INVALID_MANAGER_EMAIL`, `DUPLICATE_INVITE_ID`, `DUPLICATE_CREATOR_ID`, `INVALID_FEE`, `MAX_BELOW_STANDARD`, `MISSING_REQUIRED_FIELD`. Transport: 400 `NO_FILE`, 413 `FILE_TOO_LARGE` (> 2 MB), 415 `UNSUPPORTED_TYPE`.

Rows are Excel row numbers (header = row 1). Sheet names are matched case-insensitively and trimmed; headers are normalised (lowercase, spaces → underscores); blank rows and extra columns are ignored; `₹` and commas in fees are accepted; Excel date serials become ISO dates.

## POST /api/validate

Same input and checks as upload, nothing saved or sent. 200: `{ "ok": true, "summary": { "creators": 8, "invites": 8, "invite_ids": [...], "managers": [...] } }`.

## POST /api/inbound

Simulated creator reply; same path as a real email.

```bash
curl -X POST https://<app>/api/inbound -H 'content-type: application/json' \
  -d '{"from":"riya.kapoor@example.com","subject":"Re: [INV-001] Glowleaf × Glow Serum Launch","text":"Can we do 12k?"}'
```

Optional: `batch_id`, `invite_uid`, `in_reply_to`, `references`, `message_id`, `html`.

```json
{ "ok": true, "matched_invite": "INV-001", "batch_id": "…", "state_before": "INVITED", "state_after": "CONFIRMED",
  "action": "CONFIRM", "rule": "R8", "fee": 12000, "explanation": "…", "classification": { … } }
```

Unmatched replies return `{ "ok": true, "state_after": "UNMATCHED", "action": "STORED_UNMATCHED" }`. Replies to closed invites return `action: "IGNORED_TERMINAL"` and send nothing.

## Real replies (Gmail)

There is no webhook: creator replies land in the Gmail inbox (`GMAIL_SENDER`) and are read on every `/api/tick` (and, throttled, on dashboard/outbox views). Each Gmail message is processed once and then marked read. Matching: Gmail thread → `In-Reply-To`/`References` → `[INV-xxx]` subject tag + sender → sender with one open invite → stored as unmatched.

## POST /api/tick (GET for Vercel Cron)

Reads new Gmail replies, then runs due timers: R13 one reminder, R14 NO_RESPONSE after the reminder, R15 deadline sweep, then sends any summary that is due.

```bash
curl -X POST https://<app>/api/tick -H 'x-cron-secret: …' -H 'content-type: application/json' -d '{"fast_forward_seconds": 3000, "batch_id": "…"}'
```

`fast_forward_seconds` treats "now" as that much later (needs `ALLOW_TIME_TRAVEL=true`). It only applies to campaigns whose recipients are all test addresses (example.com, .test …): for a campaign with real recipients it returns **403** `TIME_TRAVEL_REAL_RECIPIENTS`, and without `batch_id` only test-only campaigns are moved (`batches_moved` in the response). A request with a valid `x-cron-secret` header may fast-forward any campaign. Response: `{ ok, now, inbox:{seen, processed, duplicates, failed}, reminders, no_response, deadline_closed, summaries, retried }`.

## GET /api/batches · GET /api/batches/:id?include=messages,decisions

Batch state, invites (never `max_fee`), stats (ROI, drift, decline reasons), and optionally the email thread and decision log in plain words.

## GET /api/batches/:id/summary

`text/plain` lines once the summary has been sent (404 before):

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

`?format=json` → `{ ok, sent, subject, sent_at, lines, invites:[{invite_id, status, fee}] }`.

## GET /api/outbox?batch_id=

Every outgoing email: `{ id, kind, to, subject, delivery, created_at, body_text, source }`. Kinds: `INVITE, COUNTER, CLARIFY, REMINDER, CONFIRM, DECLINE, HOLDING, ESCALATION, SUMMARY, ERROR`. Delivery: `SENT, SIMULATED, SKIPPED_SUPPRESSED, FAILED`. `body=0` omits bodies.

## GET /api/health · GET /api/template · GET /api/insights

Health `{ ok: true, … }`; template download; creator scorecard across all runs.
