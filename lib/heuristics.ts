// Deterministic safety net that runs next to Gemini (and alone when Gemini is down).
import type { Classification, OutOfBriefTopic } from "./rules";

/** Remove quoted history so we only classify what the creator wrote this time. */
export function stripQuoted(text: string): string {
  const lines = (text || "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^on .{3,200}wrote:?$/i.test(t)) break;
    if (/^-{2,}\s*original message\s*-{2,}/i.test(t)) break;
    if (/^from:\s.+/i.test(t) && out.length > 0) break;
    if (/^_{5,}$/.test(t)) break;
    if (t.startsWith(">")) continue;
    out.push(line);
  }
  return out.join("\n").trim();
}

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};

function wordsToNumber(phrase: string): number | null {
  // "twelve", "twenty five", "fifteen"
  const parts = phrase.toLowerCase().split(/[\s-]+/).filter(Boolean);
  let total = 0;
  for (const p of parts) {
    if (!(p in WORD_NUM)) return null;
    total += WORD_NUM[p];
  }
  return total || null;
}

/**
 * Finds fee amounts in rupees. Returns all plausible amounts in order of appearance.
 * Handles ₹12,000 / Rs 12000 / INR 12000 / 12k / 12K / 1.2 lakh / 1.5L / twelve thousand / 12 hazaar.
 */
export function findAmounts(text: string): number[] {
  const s = ` ${text.toLowerCase().replace(/[ ]/g, " ")} `;
  const found: { at: number; v: number }[] = [];
  const push = (at: number, v: number) => {
    if (Number.isFinite(v) && v >= 500 && v <= 100_000_000) found.push({ at, v: Math.round(v) });
  };
  let m: RegExpExecArray | null;

  const lakh = /(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l)\b/g;
  while ((m = lakh.exec(s))) push(m.index, parseFloat(m[1]) * 100_000);

  const kilo = /(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:k|thousand|hazaar|hazar|grand)\b/g;
  while ((m = kilo.exec(s))) push(m.index, parseFloat(m[1]) * 1000);

  const words = /\b((?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]*){1,2})\s*(thousand|lakh|hazaar)\b/g;
  while ((m = words.exec(s))) {
    const n = wordsToNumber(m[1].trim());
    if (n) push(m.index, n * (m[2] === "lakh" ? 100_000 : 1000));
  }

  const plain = /(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{2,3})+|\d{3,9})(?:\.\d+)?(?!\s*(?:k|thousand|lakh|l\b|%|followers|views))/g;
  while ((m = plain.exec(s))) push(m.index, Number(m[1].replace(/,/g, "")));

  const bare = /(?<![\w.₹])(\d{1,3}(?:,\d{2,3})+|\d{4,9})(?:\.\d+)?(?!\s*(?:k\b|thousand|lakh|lac|l\b|%|followers|subs|views|likes|reach|people|fans)|[\w,])/g;
  while ((m = bare.exec(s))) {
    const raw = m[1];
    const v = Number(raw.replace(/,/g, ""));
    // Skip things that look like years or dates.
    if (/^20\d\d$/.test(raw) && !/(₹|rs|inr|fee|pay|charge|rate|do it for|for)\s*$/.test(s.slice(Math.max(0, m.index - 12), m.index))) continue;
    push(m.index, v);
  }

  // De-duplicate overlapping matches at the same position.
  found.sort((a, b) => a.at - b.at);
  const out: number[] = [];
  let lastAt = -100;
  let lastV = -1;
  for (const f of found) {
    if (f.at - lastAt <= 8 && f.v === lastV) continue;
    out.push(f.v);
    lastAt = f.at;
    lastV = f.v;
  }
  return out;
}

/** The fee the creator is asking for: the amount tied to asking words, else the first non-follower amount. */
export function findProposedFee(text: string): number | null {
  const s = text.toLowerCase();
  // Ignore amounts in "other offers at 20k"? No: per brief those are still an ask above max. Keep simple: first amount.
  const amounts = findAmounts(s);
  if (amounts.length === 0) return null;
  // If the text mentions follower counts like "500k followers", findAmounts already skipped "followers" cases for plain digits,
  // but "500k followers" uses k. Remove amounts immediately followed by follower words.
  const filtered = amounts.filter((a) => {
    const k = a / 1000;
    const re = new RegExp(`\\b${k}\\s*k\\s*(followers|subs|subscribers|views|fans|reach)`, "i");
    return !re.test(s);
  });
  return filtered.length ? filtered[0] : null;
}

const OOB: { topic: OutOfBriefTopic; re: RegExp }[] = [
  { topic: "EXCLUSIVITY", re: /exclusiv|non[- ]?compete|only work with (you|glowleaf)/i },
  {
    topic: "USAGE_RIGHTS_ADS",
    re: /usage rights|content rights|reuse|re-use|repost|re-post|whitelist|white-list|spark ads?|run (it as )?ads|paid ads|boost(ed)? (the )?post|ad rights|in perpetuity|perpetual|buyout|buy-out|use (my|the) (content|video|reel) (in|for) (your )?(ads|marketing)/i,
  },
  { topic: "EXTRA_DELIVERABLES", re: /extra (reel|post|story|stories|video)|additional (reel|post|story|stories|video)|one more (reel|post)/i },
  { topic: "TIMELINE_CHANGE", re: /extend (the )?deadline|more time|push (the )?(deadline|date)|post (it )?later|after the deadline|deadline extension/i },
  { topic: "PAYMENT_TERMS", re: /advance payment|in advance|upfront|up-front|50% (now|before)|payment terms|pay (me )?before|net\s?\d+/i },
  { topic: "BARTER_OR_PRODUCT_ONLY", re: /barter|free products? (instead|only)|product only|in exchange for products?|pr package instead/i },
  { topic: "LEGAL_OR_CONTRACT", re: /\bcontract\b|\bnda\b|agreement signed|legal|lawyer|terms and conditions/i },
];

export function findOutOfBrief(text: string): OutOfBriefTopic[] {
  const out = new Set<OutOfBriefTopic>();
  for (const { topic, re } of OOB) if (re.test(text)) out.add(topic);
  return [...out];
}

const OPT_OUT_RE =
  /(don'?t|do not|dont|never|stop)\s+(e-?mail|contact|message|write to|reach out to|spam)(ing)?\s*(me)?|unsubscribe|stop (contacting|emailing|messaging)|remove me|take me off|no more (e-?mails|emails|messages)|mat (bhejo|karo) (mail|email)|email mat (karo|bhejo)/i;

export function isOptOut(text: string): boolean {
  return OPT_OUT_RE.test(text);
}

const DECLINE_RE =
  /\b(not interested|no thanks|no thank you|not for me|i'?ll pass|we'?ll pass|pass on this|can'?t (do|take) (it|this)|cannot (do|take) (it|this)|decline|not available|unable to|won'?t be able|not able to|nahi (ho payega|karna|karunga|karungi|chahiye)|nahi kar (paunga|paungi|sakta|sakti)|nope|sorry,? (i )?can'?t|have to say no|not this time|no,? (sorry|thanks))\b/i;

const ACCEPT_RE =
  /\b(yes|yep|yeah|yup|sure|ok|okay|okk+|deal|done|confirmed?|agreed?|accept(ed)?|sounds (good|great|perfect)|happy to|count me in|i'?m in|let'?s do (it|this)|works for me|haan|haa+|ha+n ji|theek hai|thik hai|chalega|pakka|bilkul|perfect|great,? (let'?s|i'?m)|lets go|let'?s go)\b/i;

const HEDGE_RE = /\b(maybe|might|not sure|let me (think|check|see)|will (think|check|get back)|depends|perhaps|kya pata|dekhte hain|soch ke batata|soch ke bataungi|thoda kam hai|thoda kam|bit low|little low|a bit less|can you do better|any flexibility|negotiable|\?\s*$)/i;

/** Heuristic classifier. `offerOnTable` lets "ok"/"yes" mean acceptance of that fee. */
export function heuristicClassify(rawText: string, offerOnTable: number): Classification {
  const text = stripQuoted(rawText) || rawText || "";
  const t = text.trim();
  const out_of_brief = findOutOfBrief(t);
  const opt_out = isOptOut(t);
  const fee = findProposedFee(t);
  const quote = t.slice(0, 200);
  const base = { opt_out, out_of_brief, justification_quote: quote, source: "heuristic" as const };

  if (!t) return { ...base, clarity: "UNCLEAR", price_stance: "NO_PRICE_SIGNAL", proposed_fee_inr: null };
  if (opt_out) return { ...base, clarity: "CLEAR", price_stance: "DECLINES", proposed_fee_inr: null };

  const declines = DECLINE_RE.test(t);
  const accepts = ACCEPT_RE.test(t);
  const hedges = HEDGE_RE.test(t);

  if (fee !== null) {
    if (fee === offerOnTable && accepts && !hedges) {
      return { ...base, clarity: "CLEAR", price_stance: "ACCEPTS_OFFER", proposed_fee_inr: fee };
    }
    return { ...base, clarity: "CLEAR", price_stance: "PROPOSES_FEE", proposed_fee_inr: fee };
  }
  if (declines && !accepts) return { ...base, clarity: "CLEAR", price_stance: "DECLINES", proposed_fee_inr: null };
  if (accepts && !declines && !hedges) return { ...base, clarity: "CLEAR", price_stance: "ACCEPTS_OFFER", proposed_fee_inr: null };
  return { ...base, clarity: "UNCLEAR", price_stance: "NO_PRICE_SIGNAL", proposed_fee_inr: null };
}
