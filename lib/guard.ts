// Output guard: runs on every outgoing creator email before it is sent.
import { findAmounts } from "./heuristics";

export const BANNED_RE = /\b(maximum|max fee|budget|approved|approval|cap|capped|ceiling|limit|exclusive|exclusivity|usage rights|whitelist(ing)?|perpetual|perpetuity|internal)\b/i;

export interface GuardInput {
  inviteId: string;
  subject: string;
  body: string;
  offerFee: number | null; // the only amount allowed in the body
  maxFee: number;
}

export interface GuardResult {
  ok: boolean;
  violations: string[];
}

export function guardCreatorEmail(g: GuardInput): GuardResult {
  const v: string[] = [];
  if (!g.subject.startsWith(`[${g.inviteId}]`)) v.push("G_SUBJECT_TAG");
  const amounts = findAmounts(g.body);
  for (const a of amounts) {
    if (a > g.maxFee) v.push("G_ABOVE_MAX");
    if (g.offerFee === null || a !== Math.round(g.offerFee)) v.push("G_WRONG_AMOUNT");
  }
  if (g.offerFee !== null && g.offerFee > g.maxFee) v.push("G_OFFER_ABOVE_MAX");
  if (BANNED_RE.test(g.body)) v.push("G_BANNED_WORD");
  if (g.body.trim().length < 20) v.push("G_TOO_SHORT");
  if (g.body.length > 2000) v.push("G_TOO_LONG");
  return { ok: v.length === 0, violations: [...new Set(v)] };
}
