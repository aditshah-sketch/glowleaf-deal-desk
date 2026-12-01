// Read models for the API and dashboard. max_fee never leaves the server.
import { getDb } from "./db";
import { summaryLines, type BatchRow, type InviteRow, type MessageRow } from "./engine";

export function publicInvite(i: InviteRow) {
  return {
    uid: i.uid,
    invite_id: i.invite_id,
    creator_id: i.creator_id,
    creator_name: i.creator_name,
    creator_email: i.creator_email,
    niche: i.niche,
    campaign: i.campaign,
    deliverables: i.deliverables,
    post_deadline: i.post_deadline,
    manager_email: i.manager_email,
    state: i.state,
    standard_fee: i.standard_fee,
    current_offer: i.current_offer,
    final_fee: i.final_fee,
    highest_ask: i.highest_ask,
    rounds: i.rounds,
    clarify_count: i.clarify_count,
    reminder_count: i.reminder_count,
    max_offered: i.max_offered,
    opted_out: i.opted_out,
    reason: i.reason,
    invited_at: i.invited_at,
    first_reply_at: i.first_reply_at,
    last_outbound_at: i.last_outbound_at,
    last_inbound_at: i.last_inbound_at,
    closed_at: i.closed_at,
    reply_seconds: i.first_reply_at && i.invited_at ? Math.round((new Date(i.first_reply_at).getTime() - new Date(i.invited_at).getTime()) / 1000) : null,
  };
}

export function publicMessage(m: MessageRow, withBody = true) {
  return {
    id: m.id,
    invite_uid: m.invite_uid,
    batch_id: m.batch_id,
    direction: m.direction,
    kind: m.kind,
    to: m.to_email,
    from: m.from_email,
    subject: m.subject,
    delivery: m.delivery,
    created_at: m.created_at,
    source: (m.meta as Record<string, unknown> | null)?.source ?? null,
    ...(withBody ? { body_text: m.body_text } : {}),
  };
}

export async function getBatch(id: string) {
  const db = await getDb();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [b] = await db.query<BatchRow>(`select * from batches where id=$1`, [id]);
  if (!b) return null;
  const invites = await db.query<InviteRow>(`select * from invites where batch_id=$1`, [id]);
  invites.sort((a, c) => a.invite_id.localeCompare(c.invite_id, "en", { numeric: true }));
  return { batch: b, invites };
}

export async function batchSummary(id: string) {
  const r = await getBatch(id);
  if (!r) return null;
  return {
    batch: r.batch,
    sent: !!r.batch.summary_sent_at,
    lines: summaryLines(r.invites),
    invites: r.invites.map((i) => ({
      invite_id: i.invite_id,
      status: i.state === "CONFIRMED" || i.state === "DECLINED" || i.state === "ESCALATED" ? i.state : i.state === "NO_RESPONSE" ? "NO_RESPONSE" : i.state,
      fee: i.state === "CONFIRMED" && i.final_fee !== null ? Math.round(i.final_fee) : null,
    })),
  };
}

export interface Stats {
  total: number;
  closed: number;
  confirmed: number;
  declined: number;
  no_response: number;
  escalated: number;
  open: number;
  target_slots: number | null;
  deals_above_max: number;
  negotiation_savings: number;
  confirmed_spend: number;
  standard_spend: number;
  manager_touches: number;
  handled_automatically: number;
  cycle_seconds: number | null;
  avg_reply_seconds: number | null;
  asked_above_standard_share: number | null;
  avg_ask_ratio: number | null;
  decline_reasons: Record<string, number>;
  keen_count: number;
}

export function computeStats(batch: BatchRow, invites: InviteRow[], keenSeconds: number): Stats {
  const by = (s: string) => invites.filter((i) => i.state === s).length;
  const confirmed = invites.filter((i) => i.state === "CONFIRMED");
  const declineReasons: Record<string, number> = {};
  for (const i of invites.filter((x) => x.state === "DECLINED")) {
    const r = i.reason ?? "CREATOR_DECLINED";
    declineReasons[r] = (declineReasons[r] ?? 0) + 1;
  }
  const replies = invites.filter((i) => i.first_reply_at && i.invited_at).map((i) => (new Date(i.first_reply_at!).getTime() - new Date(i.invited_at!).getTime()) / 1000);
  const asks = invites.filter((i) => i.highest_ask !== null && i.highest_ask > 0);
  const savings = confirmed.reduce((s, i) => s + Math.max(0, (i.highest_ask ?? 0) - (i.final_fee ?? 0)), 0);
  const escalated = by("ESCALATED");
  const closed = invites.filter((i) => ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"].includes(i.state)).length;
  return {
    total: invites.length,
    closed,
    confirmed: confirmed.length,
    declined: by("DECLINED"),
    no_response: by("NO_RESPONSE"),
    escalated,
    open: invites.length - closed,
    target_slots: batch.target_slots,
    deals_above_max: confirmed.filter((i) => (i.final_fee ?? 0) > i.max_fee).length,
    negotiation_savings: Math.round(savings),
    confirmed_spend: Math.round(confirmed.reduce((s, i) => s + (i.final_fee ?? 0), 0)),
    standard_spend: Math.round(confirmed.reduce((s, i) => s + i.standard_fee, 0)),
    manager_touches: escalated,
    handled_automatically: closed - escalated,
    cycle_seconds: batch.summary_sent_at ? Math.round((new Date(batch.summary_sent_at).getTime() - new Date(batch.created_at).getTime()) / 1000) : null,
    avg_reply_seconds: replies.length ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length) : null,
    asked_above_standard_share: invites.length ? asks.filter((i) => (i.highest_ask ?? 0) > i.standard_fee).length / invites.length : null,
    avg_ask_ratio: asks.length ? asks.reduce((s, i) => s + (i.highest_ask ?? 0) / i.standard_fee, 0) / asks.length : null,
    decline_reasons: declineReasons,
    keen_count: replies.filter((s) => s <= keenSeconds).length,
  };
}
