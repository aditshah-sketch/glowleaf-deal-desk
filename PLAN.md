# Plan

- [x] **M0** Scaffold (Next.js 16, TS strict, Tailwind), CI, schema, `/api/health`, landing page
- [x] **M1** Parse and validate with every error code; `/api/validate`, `/api/upload` (422/200/400/413/415); `scripts/make-sample-files.ts`
- [x] **M2** Queue + engine; mail adapter (`log`/`live`, reserved domains simulated); templates; Gemini wrapper with fallback; invite sending; `/api/outbox`
- [x] **M3** Classifier + heuristics; `rules.ts` `decide()`; apply; escalation
- [x] **M4** `/api/inbound`; Gmail OAuth inbox polling (exactly once, marked read); reply matching by Gmail thread and across reused invite IDs
- [x] **M5** Timers (reminder, NO_RESPONSE, deadline sweep); summary exactly once; `engine.yml`, `ci.yml`; `vercel.json` daily cron
- [x] **M6** UI: Deal Desk (upload, clock, board, drawer, needs-you, ROI, fee drift, decline reasons, scorecard), simulator, outbox, how-it-works
- [x] **M7** Hardening: concurrency/idempotency, injection, Gemini-down, guard, size/type limits, keyboard/ARIA pass
- [ ] **M8** Live deploy: GitHub repo public, Vercel linked, Neon + Gmail OAuth credentials, pinger, demo video
- [ ] Replace `tests/contract.test.ts` input with the official test example when it arrives
