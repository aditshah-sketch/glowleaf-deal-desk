// The decision function. Pure: same inputs, same output. No AI, no I/O.
// Money and status are decided here and only here.

export type InviteState =
  | "PENDING"
  | "INVITED"
  | "NEGOTIATING"
  | "CLARIFYING"
  | "CONFIRMED"
  | "DECLINED"
  | "NO_RESPONSE"
  | "ESCALATED";

export type Mode = "close_fast" | "save_money";

export const OUT_OF_BRIEF_TOPICS = [
  "EXCLUSIVITY",
  "USAGE_RIGHTS_ADS",
  "EXTRA_DELIVERABLES",
  "TIMELINE_CHANGE",
  "PAYMENT_TERMS",
  "BARTER_OR_PRODUCT_ONLY",
  "LEGAL_OR_CONTRACT",
  "OTHER_NOT_IN_BRIEF",
] as const;
export type OutOfBriefTopic = (typeof OUT_OF_BRIEF_TOPICS)[number];

export interface Classification {
  clarity: "CLEAR" | "UNCLEAR";
  price_stance: "ACCEPTS_OFFER" | "PROPOSES_FEE" | "DECLINES" | "NO_PRICE_SIGNAL";
  proposed_fee_inr: number | null;
  opt_out: boolean;
  out_of_brief: OutOfBriefTopic[];
  justification_quote: string;
  source?: "ai" | "heuristic" | "ai+heuristic";
}

export interface InviteForDecision {
  state: InviteState;
  standard_fee: number;
  max_fee: number;
  current_offer: number | null;
  rounds: number;
  clarify_count: number;
  max_offered: boolean;
  mid_counter_used: boolean;
  highest_ask: number | null;
}

export type EmailKind = "COUNTER" | "CLARIFY" | "CONFIRM" | "DECLINE_POLITE" | "HOLDING" | "ESCALATION" | "NONE";

export type DeclineReason = "CREATOR_DECLINED" | "ABOVE_MAX" | "UNCLEAR_TWICE" | "ROUND_LIMIT" | "OPTED_OUT";

export interface Decision {
  rule: string; // R0..R12
  action: "NOOP" | "OPT_OUT" | "ESCALATE" | "CLARIFY" | "DECLINE" | "CONFIRM" | "COUNTER";
  newState: InviteState;
  fee?: number; // fee for CONFIRM or COUNTER
  email: EmailKind;
  reason?: DeclineReason | string;
  patch: Partial<{
    current_offer: number;
    final_fee: number;
    rounds: number;
    clarify_count: number;
    max_offered: boolean;
    mid_counter_used: boolean;
    highest_ask: number;
    opted_out: boolean;
  }>;
  explanation: string;
}

export const TERMINAL: InviteState[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
export const isTerminal = (s: InviteState) => TERMINAL.includes(s);

export function roundTo100(n: number): number {
  return Math.round(n / 100) * 100;
}

export function inr(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export class FeeCapViolation extends Error {}

function assertWithinMax(fee: number, inv: InviteForDecision) {
  if (!(Number.isFinite(fee) && fee > 0 && fee <= inv.max_fee)) {
    throw new FeeCapViolation(`fee above max blocked`);
  }
}

export interface DecideOptions {
  mode: Mode;
  keen: boolean;
  maxRounds: number;
}

export function decide(inv: InviteForDecision, cls: Classification, opts: DecideOptions): Decision {
  const offer = inv.current_offer ?? inv.standard_fee;

  if (isTerminal(inv.state)) {
    return { rule: "R0", action: "NOOP", newState: inv.state, email: "NONE", patch: {}, explanation: "The invitation was already closed, so the reply was logged and nothing was sent." };
  }

  // R1: opt-out beats everything. Never email again.
  if (cls.opt_out) {
    return {
      rule: "R1",
      action: "OPT_OUT",
      newState: "DECLINED",
      email: "NONE",
      reason: "OPTED_OUT",
      patch: { opted_out: true },
      explanation: "The creator asked not to be emailed again, so we closed the invite and will send nothing more.",
    };
  }

  // R2: anything outside the brief goes to the manager, neither agreed nor refused.
  if (cls.out_of_brief.length > 0) {
    const patch: Decision["patch"] = {};
    if (cls.price_stance === "PROPOSES_FEE" && cls.proposed_fee_inr) {
      patch.highest_ask = Math.max(inv.highest_ask ?? 0, cls.proposed_fee_inr);
    }
    return {
      rule: "R2",
      action: "ESCALATE",
      newState: "ESCALATED",
      email: "ESCALATION",
      reason: cls.out_of_brief.join(","),
      patch,
      explanation: `The creator asked for something the brief does not cover (${cls.out_of_brief.join(", ")}), so the manager decides. Nothing was agreed or refused.`,
    };
  }

  const vague = cls.clarity === "UNCLEAR" || cls.price_stance === "NO_PRICE_SIGNAL";
  // R3 / R4: unclear replies get one clarification, then count as a no.
  if (vague && inv.clarify_count === 0) {
    return {
      rule: "R3",
      action: "CLARIFY",
      newState: "CLARIFYING",
      email: "CLARIFY",
      fee: offer,
      patch: { clarify_count: 1 },
      explanation: `The reply was unclear, so we asked once for a clear answer and restated the offer of ${inr(offer)}.`,
    };
  }
  if (vague) {
    return {
      rule: "R4",
      action: "DECLINE",
      newState: "DECLINED",
      email: "DECLINE_POLITE",
      reason: "UNCLEAR_TWICE",
      patch: {},
      explanation: "The reply was still unclear after one clarification, so the brief treats it as a no.",
    };
  }

  // R5: a clear no.
  if (cls.price_stance === "DECLINES") {
    return {
      rule: "R5",
      action: "DECLINE",
      newState: "DECLINED",
      email: "DECLINE_POLITE",
      reason: "CREATOR_DECLINED",
      patch: {},
      explanation: "The creator said no, so we thanked them and closed the invite.",
    };
  }

  // R6: a clear yes to the fee on the table.
  if (cls.price_stance === "ACCEPTS_OFFER") {
    assertWithinMax(offer, inv);
    return {
      rule: "R6",
      action: "CONFIRM",
      newState: "CONFIRMED",
      email: "CONFIRM",
      fee: offer,
      patch: { final_fee: offer, current_offer: offer },
      explanation: `The creator clearly accepted ${inr(offer)}, so the deal is confirmed.`,
    };
  }

  // PROPOSES_FEE
  const x = cls.proposed_fee_inr;
  if (!x || !Number.isFinite(x) || x <= 0) {
    // A fee stance without a number is effectively unclear.
    return decide(inv, { ...cls, clarity: "UNCLEAR", price_stance: "NO_PRICE_SIGNAL" }, opts);
  }
  const highest = Math.max(inv.highest_ask ?? 0, x);

  // R7: asking for the offer or less: take it at their number.
  if (x <= offer) {
    assertWithinMax(x, inv);
    return {
      rule: "R7",
      action: "CONFIRM",
      newState: "CONFIRMED",
      email: "CONFIRM",
      fee: x,
      patch: { final_fee: x, current_offer: x, highest_ask: highest },
      explanation: `The creator asked for ${inr(x)}, which is within the offer on the table, so the deal is confirmed at ${inr(x)}.`,
    };
  }

  if (x <= inv.max_fee) {
    // R9: Save-money mode, keen creator, one in-between counter.
    if (opts.mode === "save_money" && opts.keen && !inv.mid_counter_used && x > inv.standard_fee) {
      const mid = roundTo100(inv.standard_fee + (x - inv.standard_fee) / 2);
      if (inv.rounds >= opts.maxRounds) {
        return roundLimit(inv, highest);
      }
      if (mid < x && mid > offer) {
        assertWithinMax(mid, inv);
        return {
          rule: "R9",
          action: "COUNTER",
          newState: "NEGOTIATING",
          email: "COUNTER",
          fee: mid,
          patch: { current_offer: mid, mid_counter_used: true, rounds: inv.rounds + 1, highest_ask: highest },
          explanation: `Save-money mode: the creator replied quickly and asked for ${inr(x)}, so we countered once in between at ${inr(mid)}.`,
        };
      }
    }
    // R8: within the approved range: agree.
    assertWithinMax(x, inv);
    return {
      rule: "R8",
      action: "CONFIRM",
      newState: "CONFIRMED",
      email: "CONFIRM",
      fee: x,
      patch: { final_fee: x, current_offer: x, highest_ask: highest },
      explanation: `The creator asked for ${inr(x)}, which is within the approved range, so the deal is confirmed at ${inr(x)}.`,
    };
  }

  // Above max.
  if (inv.max_offered) {
    return {
      rule: "R11",
      action: "DECLINE",
      newState: "DECLINED",
      email: "DECLINE_POLITE",
      reason: "ABOVE_MAX",
      patch: { highest_ask: highest },
      explanation: `The creator still wanted ${inr(x)} after we offered the approved fee once, so we said a polite no.`,
    };
  }
  if (inv.rounds >= opts.maxRounds) {
    return roundLimit(inv, highest);
  }
  assertWithinMax(inv.max_fee, inv);
  return {
    rule: "R10",
    action: "COUNTER",
    newState: "NEGOTIATING",
    email: "COUNTER",
    fee: inv.max_fee,
    patch: { current_offer: inv.max_fee, max_offered: true, rounds: inv.rounds + 1, highest_ask: highest },
    explanation: `The creator asked for ${inr(x)}, above the approved limit, so we offered the approved fee of ${inr(inv.max_fee)} once.`,
  };
}

function roundLimit(inv: InviteForDecision, highest: number): Decision {
  return {
    rule: "R12",
    action: "DECLINE",
    newState: "DECLINED",
    email: "DECLINE_POLITE",
    reason: "ROUND_LIMIT",
    patch: { highest_ask: highest },
    explanation: "Three rounds passed without a deal, so we let the creator go politely.",
  };
}
