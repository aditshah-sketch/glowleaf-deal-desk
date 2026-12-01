export type Invite = {
  uid: string; invite_id: string; creator_id: string; creator_name: string; creator_email: string; niche: string | null;
  campaign: string; deliverables: string; post_deadline: string; manager_email: string;
  state: string; standard_fee: number; current_offer: number | null; final_fee: number | null; highest_ask: number | null;
  rounds: number; clarify_count: number; reminder_count: number; max_offered: boolean; opted_out: boolean; reason: string | null;
  invited_at: string | null; first_reply_at: string | null; last_outbound_at: string | null; last_inbound_at: string | null; closed_at: string | null;
  reply_seconds: number | null;
};
export type Msg = { id: string; invite_uid: string | null; batch_id: string | null; direction: "IN" | "OUT"; kind: string; to: string; from: string; subject: string; delivery: string; created_at: string; body_text: string | null; source: string | null };
export type Decision = { id: string; invite_uid: string; invite_id: string; at: string; trigger: string; rule: string; action: string; from_state: string; to_state: string; explanation: string; classifier: { justification_quote?: string; out_of_brief?: string[]; price_stance?: string; proposed_fee_inr?: number | null } | null };
export type Stats = {
  total: number; closed: number; confirmed: number; declined: number; no_response: number; escalated: number; open: number;
  deals_above_max: number; negotiation_savings: number; confirmed_spend: number; standard_spend: number; manager_touches: number;
  handled_automatically: number; cycle_seconds: number | null; avg_reply_seconds: number | null; asked_above_standard_share: number | null;
  avg_ask_ratio: number | null; decline_reasons: Record<string, number>; keen_count: number; target_slots: number | null;
};
export type Batch = { id: string; created_at: string; mode: string; deadline_at: string; status: string; summary_sent_at: string | null; target_slots: number | null; source_filename: string | null };
export type BatchData = { ok: boolean; batch: Batch; invites: Invite[]; stats: Stats; messages?: Msg[]; decisions?: Decision[] };
export type BatchListItem = { id: string; created_at: string; mode: string; status: string; deadline_at: string; summary_sent_at: string | null; source_filename: string | null; target_slots: number | null; invites: number; closed: number; confirmed: number; campaign?: string | null };
export type Health = { ok: boolean; email_mode: string; ai: string; db: string; live_send_allowlist?: number };
export const TERMINAL = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
export const KEEN_SECONDS = 900;
