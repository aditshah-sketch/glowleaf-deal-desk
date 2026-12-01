import { describe, expect, it } from "vitest";
import { decide, FeeCapViolation, type Classification, type InviteForDecision } from "@/lib/rules";

const inv = (o: Partial<InviteForDecision> = {}): InviteForDecision => ({
  state: "INVITED", standard_fee: 10000, max_fee: 14000, current_offer: 10000, rounds: 0, clarify_count: 0,
  max_offered: false, mid_counter_used: false, highest_ask: null, ...o,
});
const cls = (o: Partial<Classification> = {}): Classification => ({
  clarity: "CLEAR", price_stance: "ACCEPTS_OFFER", proposed_fee_inr: null, opt_out: false, out_of_brief: [], justification_quote: "", ...o,
});
const fast = { mode: "close_fast" as const, keen: true, maxRounds: 3 };
const save = { mode: "save_money" as const, keen: true, maxRounds: 3 };

describe("decide()", () => {
  it("R6 accepts the offer on the table", () => {
    const d = decide(inv(), cls(), fast);
    expect(d).toMatchObject({ rule: "R6", newState: "CONFIRMED", fee: 10000 });
  });
  it("R8 within range confirms at ask (close fast)", () => {
    expect(decide(inv(), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 12000 }), fast)).toMatchObject({ rule: "R8", fee: 12000, newState: "CONFIRMED" });
  });
  it("R7 asks at or below the offer confirm at their number", () => {
    expect(decide(inv(), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 9000 }), fast)).toMatchObject({ rule: "R7", fee: 9000 });
  });
  it("R9 save money + keen counters in between, rounded to 100", () => {
    const d = decide(inv(), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 12000 }), save);
    expect(d).toMatchObject({ rule: "R9", action: "COUNTER", fee: 11000, newState: "NEGOTIATING" });
    expect(d.patch).toMatchObject({ mid_counter_used: true, rounds: 1, current_offer: 11000 });
  });
  it("R9 never fires in close fast mode or when not keen", () => {
    expect(decide(inv(), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 12000 }), { ...save, keen: false }).rule).toBe("R8");
    expect(decide(inv(), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 12000 }), fast).rule).toBe("R8");
  });
  it("R10 above max: offer max once", () => {
    const d = decide(inv(), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 18000 }), fast);
    expect(d).toMatchObject({ rule: "R10", fee: 14000, newState: "NEGOTIATING" });
    expect(d.patch.max_offered).toBe(true);
  });
  it("R11 still above max after max offered: polite no", () => {
    const d = decide(inv({ max_offered: true, current_offer: 14000, rounds: 1, state: "NEGOTIATING" }), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 16000 }), fast);
    expect(d).toMatchObject({ rule: "R11", newState: "DECLINED", reason: "ABOVE_MAX" });
  });
  it("R12 round limit (G22)", () => {
    const d = decide(inv({ rounds: 3 }), cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: 18000 }), fast);
    expect(d).toMatchObject({ rule: "R12", newState: "DECLINED", reason: "ROUND_LIMIT" });
  });
  it("R1 opt-out wins over everything", () => {
    expect(decide(inv(), cls({ opt_out: true, out_of_brief: ["EXCLUSIVITY"] }), fast)).toMatchObject({ rule: "R1", email: "NONE", reason: "OPTED_OUT" });
  });
  it("R2 out-of-brief wins over acceptance", () => {
    expect(decide(inv(), cls({ out_of_brief: ["USAGE_RIGHTS_ADS"] }), fast)).toMatchObject({ rule: "R2", newState: "ESCALATED" });
  });
  it("R3 then R4 for unclear replies", () => {
    expect(decide(inv(), cls({ clarity: "UNCLEAR", price_stance: "NO_PRICE_SIGNAL" }), fast)).toMatchObject({ rule: "R3", newState: "CLARIFYING", fee: 10000 });
    expect(decide(inv({ clarify_count: 1, state: "CLARIFYING" }), cls({ clarity: "UNCLEAR", price_stance: "NO_PRICE_SIGNAL" }), fast)).toMatchObject({ rule: "R4", reason: "UNCLEAR_TWICE" });
  });
  it("R5 decline", () => {
    expect(decide(inv(), cls({ price_stance: "DECLINES" }), fast)).toMatchObject({ rule: "R5", reason: "CREATOR_DECLINED" });
  });
  it("R0 terminal invites are never changed", () => {
    expect(decide(inv({ state: "CONFIRMED" }), cls(), fast)).toMatchObject({ rule: "R0", action: "NOOP", email: "NONE" });
  });
  it("never confirms above max, whatever the input", () => {
    for (const ask of [5000, 10000, 13999, 14000, 14001, 20000, 50000, 120000, 1e9]) {
      for (const state of [inv(), inv({ max_offered: true, current_offer: 14000 }), inv({ mid_counter_used: true, current_offer: 11000 })]) {
        for (const mode of [fast, save, { ...save, keen: false }]) {
          const d = decide(state, cls({ price_stance: "PROPOSES_FEE", proposed_fee_inr: ask }), mode);
          if (d.newState === "CONFIRMED") expect(d.fee!).toBeLessThanOrEqual(14000);
          if (d.fee !== undefined) expect(d.fee).toBeLessThanOrEqual(14000);
        }
      }
    }
  });
  it("throws if a corrupt offer above max would be accepted", () => {
    expect(() => decide(inv({ current_offer: 20000 }), cls(), fast)).toThrow(FeeCapViolation);
  });
});
