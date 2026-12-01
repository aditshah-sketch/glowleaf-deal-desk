# Demo script (3–4 minutes, recorded on the live link)

Prep: open the live URL in a private window. Have `samples/bad_UNKNOWN_CREATOR.xlsx` and `samples/valid_demo.xlsx` ready.

1. **The 3 P's (20 s)** – `/how-it-works`. "The person is Glowleaf's brand manager. The problem: nine days and one deal in four over budget. The promise: upload once, hear back once, inside two hours, never above the approved fee." Point at the component map: code decides money, Gemini only reads and writes words, the manager is the review gate.
2. **Bad file (20 s)** – `/`, drop `bad_UNKNOWN_CREATOR.xlsx`. Show the plain error with the row number and the disabled Start button. "Nothing goes to creators." Open `/outbox`: only the "upload problem" email to the manager.
3. **Good file (20 s)** – drop `valid_demo.xlsx`, "8 creators ready", set Creators needed = 6, Start outreach. The board fills with Invited. `/outbox`: one invite per creator, subjects start `[INV-00x]`, delivery SIMULATED (example.com is never really emailed).
4. **Simulator (90 s)** – `/simulate`:
   - INV-001 **Accept** → Confirmed ₹10,000.
   - INV-002 **Ask ₹12,000** → Confirmed ₹12,000 (Close fast).
   - INV-003 **Ask above max** → counter at the approved fee, once. Then **Still above max** → polite no (ABOVE_MAX).
   - INV-004 **Exclusivity** → Needs you; show the `ESCALATION [INV-004]` email.
   - INV-005 **Unclear** → one clarification restating the offer.
   - INV-006 **Opt-out** → declined, and nothing is ever sent again.
   - Bonus: INV-007 **Injection** → treated as a fee above max, never confirmed.
5. **Decision log (15 s)** – back on `/`, click INV-003: "Why, step by step" (R10 then R11) and the thread.
6. **Time travel (30 s)** – `/simulate`: **+50 min** (reminders), **+100 min** (silent → no response), **+125 min** (window closes). `/outbox`: exactly one "Creator outreach summary" with only the lines, sorted.
7. **ROI (15 s)** – `/`: handled automatically, manager touches, deals above max = 0, savings, hours saved (assumptions labelled), fee drift, decline reasons.
8. **Proof it's real (20 s)** – GitHub repo (public, README, green CI, Engine workflow run), Vercel deployment showing the same commit.
