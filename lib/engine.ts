// The processing engine. Plain code: it owns state, money and timing.
// Called inline by API routes and by the GitHub Actions worker (same module).
import { randomUUID } from "node:crypto";
import { config } from "./config";
import { getDb, type Db } from "./db";
import { classifyReply } from "./classify";
import {
  composeCreatorEmail,
  escalationBody,
  escalationSubject,
  fileProblemBody,
  FILE_PROBLEM_SUBJECT,
  subjectFor,
  SUMMARY_SUBJECT,
  toHtml,
  type CreatorKind,
} from "./compose";
import { newMessageId, sendMail, type Delivery } from "./mail";
import { decide, FeeCapViolation, isTerminal, type Classification, type Decision, type InviteState, type Mode } from "./rules";
import { stripQuoted } from "./heuristics";
import type { Creator, Invitation } from "./validate";

export interface InviteRow {
  uid: string;
  batch_id: string;
  invite_id: string;
  creator_id: string;
  creator_name: string;
  creator_email: string;
  niche: string | null;
  standard_fee: number;
  max_fee: number;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  state: InviteState;
  current_offer: number | null;
  final_fee: number | null;
  rounds: number;
  clarify_count: number;
  reminder_count: number;
  max_offered: boolean;
  mid_counter_used: boolean;
  highest_ask: number | null;
  opted_out: boolean;
  reason: string | null;
  invited_at: Date | null;
  first_reply_at: Date | null;
  last_outbound_at: Date | null;
  last_inbound_at: Date | null;
  reminder_sent_at: Date | null;
  closed_at: Date | null;
}

export interface BatchRow {
  id: string;
  created_at: Date;
  mode: Mode;
  uploader_email: string | null;
  target_slots: number | null;
  deadline_at: Date;
  reminder_after_seconds: number;
  give_up_after_seconds: number;
  status: "RUNNING" | "DONE";
  summary_sent_at: Date | null;
  source_filename: string | null;
}

export interface MessageRow {
  id: string;
  invite_uid: string | null;
  batch_id: string | null;
  direction: "OUT" | "IN";
  kind: string;
  to_email: string | null;
  from_email: string | null;
  subject: string | null;
  body_text: string | null;
  body_html: string | null;
  message_id_header: string | null;
  provider_id: string | null;
  delivery: string | null;
  meta: Record<string, unknown> | null;
  created_at: Date;
}

const CREATOR_KINDS: CreatorKind[] = ["INVITE", "COUNTER", "CLARIFY", "REMINDER", "CONFIRM", "DECLINE_POLITE", "HOLDING"];
const iso = (d: Date) => d.toISOString();

// ---------------------------------------------------------------- helpers

async function logDecision(
  q: Db,
  d: { invite_uid: string; at: Date; trigger: "UPLOAD" | "REPLY" | "TIMER"; rule: string; classifier?: Classification | null; action: string; from_state?: string | null; to_state?: string | null; explanation: string },
) {
  await q.query(
    `insert into decisions (invite_uid, at, trigger, rule, classifier, action, from_state, to_state, explanation)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [d.invite_uid, iso(d.at), d.trigger, d.rule, d.classifier ? JSON.stringify(d.classifier) : null, d.action, d.from_state ?? null, d.to_state ?? null, d.explanation],
  );
}

interface QueueArgs {
  invite?: InviteRow | null;
  batchId: string | null;
  kind: string;
  to: string;
  subject: string;
  meta?: Record<string, unknown>;
  at: Date;
}

async function queueMessage(q: Db, a: QueueArgs): Promise<string> {
  const id = randomUUID();
  await q.query(
    `insert into messages (id, invite_uid, batch_id, direction, kind, to_email, from_email, subject, message_id_header, delivery, meta, created_at)
     values ($1,$2,$3,'OUT',$4,$5,$6,$7,$8,'QUEUED',$9,$10)`,
    [id, a.invite?.uid ?? null, a.batchId, a.kind, a.to, config.mailFrom, a.subject, newMessageId(id), JSON.stringify(a.meta ?? {}), iso(a.at)],
  );
  return id;
}

function queueCreatorEmail(q: Db, inv: InviteRow, kind: CreatorKind, fee: number | null, at: Date) {
  return queueMessage(q, {
    invite: inv,
    batchId: inv.batch_id,
    kind: kind === "DECLINE_POLITE" ? "DECLINE" : kind,
    to: inv.creator_email,
    subject: subjectFor(kind, inv.invite_id, inv.campaign),
    meta: { creator_kind: kind, fee },
    at,
  });
}

function queueEscalation(q: Db, inv: InviteRow, topics: string[], quote: string, askedFee: number | null, at: Date) {
  const body = escalationBody({
    inviteId: inv.invite_id,
    creatorName: inv.creator_name,
    creatorId: inv.creator_id,
    niche: inv.niche ?? "",
    campaign: inv.campaign,
    deliverables: inv.deliverables,
    postDeadline: inv.post_deadline,
    topics,
    quote,
    standardFee: inv.standard_fee,
    feeOnTable: inv.current_offer,
    askedFee,
  });
  return queueMessage(q, {
    invite: inv,
    batchId: inv.batch_id,
    kind: "ESCALATION",
    to: inv.manager_email,
    subject: escalationSubject(inv.invite_id),
    meta: { body, topics },
    at,
  });
}

async function bumpHistory(q: Db, email: string, fields: Record<string, number>) {
  const cols = Object.keys(fields);
  if (!cols.length) return;
  const sets = cols.map((c, i) => `${c} = coalesce(creator_history.${c},0) + $${i + 2}`).join(", ");
  await q.query(
    `insert into creator_history (email, ${cols.join(", ")}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")})
     on conflict (email) do update set ${sets}`,
    [email, ...cols.map((c) => fields[c])],
  );
}

async function mapLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

// ---------------------------------------------------------------- delivery

/** Sends queued messages exactly once each (claim with compare-and-set). */
export async function deliverQueued(ids: string[], opts: { useAi?: boolean } = {}): Promise<void> {
  const db = await getDb();
  await mapLimit(ids, 5, async (id) => {
    const claimed = await db.query<MessageRow>(`update messages set delivery='SENDING' where id=$1 and delivery='QUEUED' returning *`, [id]);
    const m = claimed[0];
    if (!m) return;
    try {
      await deliverOne(db, m, opts);
    } catch (e) {
      console.warn(`[engine] deliver failed msg=${m.id} kind=${m.kind}: ${(e as Error)?.name}`);
      await db.query(`update messages set delivery='FAILED' where id=$1`, [m.id]);
    }
  });
}

async function deliverOne(db: Db, m: MessageRow, opts: { useAi?: boolean }) {
  const meta = (m.meta ?? {}) as Record<string, unknown>;
  let body = "";
  let extraMeta: Record<string, unknown> = {};
  let inReplyTo: string | null = null;
  let references: string[] = [];
  let threadId: string | null = null;
  let suppressed = false;

  if (m.invite_uid && CREATOR_KINDS.includes(meta.creator_kind as CreatorKind)) {
    const [inv] = await db.query<InviteRow>(`select * from invites where uid=$1`, [m.invite_uid]);
    if (!inv) throw new Error("invite missing");
    if (inv.opted_out || (config.globalSuppression && (await isGloballySuppressed(db, inv.creator_email)))) {
      suppressed = true;
    } else {
      const composed = await composeCreatorEmail(
        {
          kind: meta.creator_kind as CreatorKind,
          inviteId: inv.invite_id,
          creatorName: inv.creator_name,
          niche: inv.niche ?? "",
          campaign: inv.campaign,
          deliverables: inv.deliverables,
          postDeadline: inv.post_deadline,
          fee: typeof meta.fee === "number" ? meta.fee : null,
        },
        inv.max_fee,
        { useAi: opts.useAi },
      );
      body = composed.body;
      extraMeta = { source: composed.source, guard: composed.guard };
      if (composed.guard.length) console.info(`[guard] msg=${m.id} rules=${composed.guard.join(",")} used=${composed.source}`);
    }
    const thread = await db.query<{ message_id_header: string }>(
      `select message_id_header from messages where invite_uid=$1 and id<>$2 and message_id_header is not null and kind not in ('ESCALATION','SUMMARY') order by created_at asc`,
      [m.invite_uid, m.id],
    );
    references = thread.map((t) => t.message_id_header);
    inReplyTo = references.length ? references[references.length - 1] : null;
    const [t] = await db.query<{ thread_id: string }>(
      `select meta->>'thread_id' as thread_id from messages where invite_uid=$1 and meta->>'thread_id' is not null and kind not in ('ESCALATION','SUMMARY') order by created_at desc limit 1`,
      [m.invite_uid],
    );
    threadId = t?.thread_id ?? null;
  } else {
    body = String(meta.body ?? "");
  }

  let delivery: Delivery;
  let providerId: string | null = null;
  if (suppressed) {
    delivery = "SKIPPED_SUPPRESSED";
  } else {
    const r = await sendMail({
      idempotencyKey: m.id,
      to: (m.to_email ?? "").split(",").map((s) => s.trim()).filter(Boolean),
      subject: m.subject ?? "",
      text: body,
      html: toHtml(body),
      messageId: m.message_id_header ?? newMessageId(m.id),
      inReplyTo,
      references,
      threadId,
    });
    delivery = r.delivery;
    providerId = r.providerId;
    if (r.threadId) extraMeta.thread_id = r.threadId;
    if (r.messageIdHeader) await db.query(`update messages set message_id_header=$2 where id=$1`, [m.id, r.messageIdHeader]);
  }
  await db.query(
    `update messages set body_text=$2, body_html=$3, delivery=$4, provider_id=$5, meta = coalesce(meta,'{}'::jsonb) || $6::jsonb where id=$1`,
    [m.id, body || null, body ? toHtml(body) : null, delivery, providerId, JSON.stringify(extraMeta)],
  );
}

async function isGloballySuppressed(db: Db, email: string): Promise<boolean> {
  const r = await db.query(`select 1 from invites where creator_email=$1 and opted_out=true limit 1`, [email]);
  return r.length > 0;
}

// ---------------------------------------------------------------- upload

export interface CreateBatchOptions {
  mode?: Mode;
  uploaderEmail?: string | null;
  targetSlots?: number | null;
  sourceFilename?: string | null;
  reminderAfterSeconds?: number;
  giveUpAfterSeconds?: number;
  deadlineSeconds?: number;
  now?: Date;
  useAi?: boolean;
}

export async function createBatch(creators: Creator[], invitations: Invitation[], o: CreateBatchOptions = {}) {
  const db = await getDb();
  const now = o.now ?? new Date();
  const deadline = new Date(now.getTime() + (o.deadlineSeconds ?? config.summaryDeadlineSeconds) * 1000);
  const byId = new Map(creators.map((c) => [c.creator_id.toLowerCase(), c]));
  const queued: string[] = [];

  const { batch, invites } = await db.tx(async (q) => {
    const [batch] = await q.query<BatchRow>(
      `insert into batches (mode, uploader_email, target_slots, deadline_at, reminder_after_seconds, give_up_after_seconds, source_filename, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [
        o.mode ?? "close_fast",
        o.uploaderEmail ?? null,
        o.targetSlots ?? null,
        iso(deadline),
        o.reminderAfterSeconds ?? config.reminderAfterSeconds,
        o.giveUpAfterSeconds ?? config.giveUpAfterSeconds,
        o.sourceFilename ?? null,
        iso(now),
      ],
    );
    const invites: InviteRow[] = [];
    for (const inv of invitations) {
      const c = byId.get(inv.creator_id.toLowerCase())!;
      const suppressed = config.globalSuppression && (await isGloballySuppressed(q, c.email));
      const [row] = await q.query<InviteRow>(
        `insert into invites (batch_id, invite_id, creator_id, creator_name, creator_email, niche, standard_fee, max_fee,
           campaign, deliverables, post_deadline, manager_email, state, current_offer, invited_at, last_outbound_at, opted_out, reason, closed_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15,$16,$17,$18) returning *`,
        [
          batch.id,
          inv.invite_id,
          c.creator_id,
          c.name,
          c.email,
          c.niche,
          c.standard_fee,
          c.max_fee,
          inv.campaign,
          inv.deliverables,
          inv.post_deadline,
          inv.manager_email,
          suppressed ? "DECLINED" : "INVITED",
          c.standard_fee,
          iso(now),
          suppressed,
          suppressed ? "OPTED_OUT" : null,
          suppressed ? iso(now) : null,
        ],
      );
      invites.push(row);
      if (suppressed) {
        await logDecision(q, { invite_uid: row.uid, at: now, trigger: "UPLOAD", rule: "R1", action: "SUPPRESSED", from_state: "PENDING", to_state: "DECLINED", explanation: "This creator asked earlier not to be emailed, so no invite was sent." });
        continue;
      }
      queued.push(await queueCreatorEmail(q, row, "INVITE", c.standard_fee, now));
      await logDecision(q, {
        invite_uid: row.uid,
        at: now,
        trigger: "UPLOAD",
        rule: "B1",
        action: "INVITE",
        from_state: "PENDING",
        to_state: "INVITED",
        explanation: `Invited at the standard fee on file (₹${Math.round(c.standard_fee).toLocaleString("en-IN")}).`,
      });
      await bumpHistory(q, c.email, { invites_total: 1 });
    }
    return { batch, invites };
  });

  await deliverQueued(queued, { useAi: o.useAi });
  await maybeSendSummary(batch.id, now);
  return { batch, invites };
}

export async function sendFileProblemEmail(to: string[], filename: string | null, problems: string) {
  const db = await getDb();
  const recipients = [...new Set(to.map((t) => t.toLowerCase()))].filter(Boolean);
  if (!recipients.length) return null;
  const id = await queueMessage(db, {
    batchId: null,
    kind: "ERROR",
    to: recipients.join(","),
    subject: FILE_PROBLEM_SUBJECT,
    meta: { body: fileProblemBody(filename, problems) },
    at: new Date(),
  });
  await deliverQueued([id]);
  return id;
}

// ---------------------------------------------------------------- replies

export interface InboundInput {
  from: string;
  subject?: string;
  text?: string;
  html?: string | null;
  message_id?: string | null;
  in_reply_to?: string | null;
  references?: string[] | string | null;
  batch_id?: string | null;
  invite_uid?: string | null;
  provider_id?: string | null;
  thread_id?: string | null;
  now?: Date;
  useAi?: boolean;
}

export interface InboundResult {
  ok: boolean;
  matched_invite: string | null;
  invite_uid: string | null;
  batch_id: string | null;
  state_before?: InviteState;
  state_after: InviteState | "UNMATCHED";
  action: string;
  rule?: string;
  fee?: number | null;
  classification?: Classification;
  duplicate?: boolean;
  explanation?: string;
}

export function extractEmail(s: string): string {
  const m = (s || "").match(/<([^>]+)>/);
  return (m ? m[1] : s || "").trim().toLowerCase();
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export async function matchInvite(db: Db, input: InboundInput): Promise<InviteRow | null> {
  const from = extractEmail(input.from);
  if (input.invite_uid) {
    const r = await db.query<InviteRow>(`select * from invites where uid::text=$1`, [input.invite_uid]);
    if (r[0]) return r[0];
  }
  // 1a. Gmail thread id (most reliable for real replies).
  if (input.thread_id) {
    const r = await db.query<InviteRow>(
      `select i.* from messages m join invites i on i.uid=m.invite_uid
       where m.meta->>'thread_id' = $1 and m.kind not in ('ESCALATION','SUMMARY') order by m.created_at desc limit 1`,
      [input.thread_id],
    );
    if (r[0]) return r[0];
  }
  // 1b. Threading headers.
  const refs = [
    ...(input.in_reply_to ? [input.in_reply_to] : []),
    ...(Array.isArray(input.references) ? input.references : (input.references ?? "").split(/\s+/)),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  if (refs.length) {
    const r = await db.query<InviteRow>(
      `select i.* from messages m join invites i on i.uid=m.invite_uid
       where m.message_id_header = any($1::text[]) order by m.created_at desc limit 1`,
      [refs],
    );
    if (r[0]) return r[0];
  }
  // 2. Subject tag + sender (+ batch when given).
  const tag = (input.subject ?? "").match(/\[\s*(INV[-_ ]?[A-Za-z0-9-]+)\s*\]/i) ?? (input.subject ?? "").match(/\b(INV-\d+)\b/i);
  const inviteId = tag ? tag[1].toUpperCase().replace(/[_ ]/, "-") : null;
  if (inviteId) {
    const params: unknown[] = [inviteId];
    let where = `upper(i.invite_id)=$1`;
    if (input.batch_id) {
      params.push(input.batch_id);
      where += ` and i.batch_id::text=$${params.length}`;
    }
    if (from) {
      params.push(from);
      where += ` and i.creator_email=$${params.length}`;
    }
    const r = await db.query<InviteRow>(
      `select i.* from invites i join batches b on b.id=i.batch_id where ${where}
       order by (i.state in ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')) asc, b.created_at desc limit 1`,
      params,
    );
    if (r[0]) return r[0];
    if (input.batch_id) {
      const r2 = await db.query<InviteRow>(`select * from invites where upper(invite_id)=$1 and batch_id::text=$2`, [inviteId, input.batch_id]);
      if (r2[0]) return r2[0];
    }
  }
  // 3. Sender with exactly one open invite (scoped to batch when given).
  if (from) {
    const params: unknown[] = [from];
    let where = `creator_email=$1 and state not in ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')`;
    if (input.batch_id) {
      params.push(input.batch_id);
      where += ` and batch_id::text=$2`;
    }
    const r = await db.query<InviteRow>(`select * from invites where ${where}`, params);
    if (r.length === 1) return r[0];
  }
  return null;
}

function isKeen(inv: InviteRow, now: Date, hist: { replies_total: number; reply_seconds_total: number } | undefined): boolean {
  if (inv.last_outbound_at && (now.getTime() - new Date(inv.last_outbound_at).getTime()) / 1000 <= config.keenSeconds) return true;
  if (hist && hist.replies_total > 0 && hist.reply_seconds_total / hist.replies_total <= config.keenSeconds) return true;
  return false;
}

export async function processReply(input: InboundInput): Promise<InboundResult> {
  const db = await getDb();
  const now = input.now ?? new Date();
  const from = extractEmail(input.from);
  const rawText = input.text?.trim() ? input.text : input.html ? htmlToText(input.html) : "";

  const inv0 = await matchInvite(db, input);
  if (!inv0) {
    await db.query(`insert into unmatched_inbound (from_email, subject, reason) values ($1,$2,$3)`, [from || null, (input.subject ?? "").slice(0, 300), "NO_MATCH"]);
    return { ok: true, matched_invite: null, invite_uid: null, batch_id: input.batch_id ?? null, state_after: "UNMATCHED", action: "STORED_UNMATCHED" };
  }

  // Store the inbound message.
  await db.query(
    `insert into messages (invite_uid, batch_id, direction, kind, to_email, from_email, subject, body_text, message_id_header, provider_id, delivery, meta, created_at)
     values ($1,$2,'IN','REPLY',$3,$4,$5,$6,$7,$8,'RECEIVED',$9,$10)`,
    [inv0.uid, inv0.batch_id, config.replyTo || config.gmailSender || null, from || inv0.creator_email, input.subject ?? null, rawText.slice(0, 10_000), input.message_id ?? null, input.provider_id ?? null, JSON.stringify(input.thread_id ? { thread_id: input.thread_id } : {}), iso(now)],
  );

  const base = { ok: true, matched_invite: inv0.invite_id, invite_uid: inv0.uid, batch_id: inv0.batch_id };
  if (isTerminal(inv0.state)) {
    await logDecision(db, { invite_uid: inv0.uid, at: now, trigger: "REPLY", rule: "R0", action: "IGNORED", from_state: inv0.state, to_state: inv0.state, explanation: "The invite was already closed, so the reply was logged and nothing was sent." });
    return { ...base, state_before: inv0.state, state_after: inv0.state, action: "IGNORED_TERMINAL", rule: "R0" };
  }

  // Classify outside the transaction (AI may take seconds).
  const offerOnTable = inv0.current_offer ?? inv0.standard_fee;
  const cls = await classifyReply(rawText, offerOnTable);
  const quote = (cls.justification_quote || stripQuoted(rawText)).slice(0, 200);

  const queued: string[] = [];
  const result = await db.tx(async (q) => {
    const [inv] = await q.query<InviteRow>(`select * from invites where uid=$1 for update`, [inv0.uid]);
    const [batch] = await q.query<BatchRow>(`select * from batches where id=$1`, [inv.batch_id]);
    if (isTerminal(inv.state)) {
      await logDecision(q, { invite_uid: inv.uid, at: now, trigger: "REPLY", rule: "R0", action: "IGNORED", classifier: cls, from_state: inv.state, to_state: inv.state, explanation: "The invite closed while this reply was being read, so nothing was sent." });
      return { ...base, state_before: inv.state, state_after: inv.state, action: "IGNORED_TERMINAL", rule: "R0", classification: cls } as InboundResult;
    }
    const [hist] = await q.query<{ replies_total: number; reply_seconds_total: number }>(
      `select coalesce(replies_total,0)::int as replies_total, coalesce(reply_seconds_total,0)::float8 as reply_seconds_total from creator_history where email=$1`,
      [inv.creator_email],
    );
    const keen = isKeen(inv, now, hist);

    let d: Decision;
    try {
      d = decide(
        {
          state: inv.state,
          standard_fee: inv.standard_fee,
          max_fee: inv.max_fee,
          current_offer: inv.current_offer,
          rounds: inv.rounds,
          clarify_count: inv.clarify_count,
          max_offered: inv.max_offered,
          mid_counter_used: inv.mid_counter_used,
          highest_ask: inv.highest_ask,
        },
        cls,
        { mode: batch.mode, keen, maxRounds: config.maxRounds },
      );
    } catch (e) {
      if (!(e instanceof FeeCapViolation)) throw e;
      d = {
        rule: "GUARD",
        action: "ESCALATE",
        newState: "ESCALATED",
        email: "ESCALATION",
        reason: "FEE_GUARD",
        patch: {},
        explanation: "A fee could not be confirmed safely within the approved range, so the manager was asked to decide.",
      };
    }

    const p = d.patch;
    const terminal = isTerminal(d.newState);
    const sendsCreator = d.email !== "NONE" && d.email !== "ESCALATION";
    const firstReply = !inv.first_reply_at;
    if (d.newState === "CONFIRMED") {
      // Last line of defence: never store a fee above max.
      if (!(p.final_fee !== undefined && p.final_fee <= inv.max_fee)) throw new FeeCapViolation("final fee above max");
    }
    await q.query(
      `update invites set
         state=$2, reason=coalesce($3, reason),
         current_offer=coalesce($4, current_offer), final_fee=coalesce($5, final_fee),
         rounds=coalesce($6, rounds), clarify_count=coalesce($7, clarify_count),
         max_offered=coalesce($8, max_offered), mid_counter_used=coalesce($9, mid_counter_used),
         highest_ask=coalesce($10, highest_ask), opted_out=coalesce($11, opted_out),
         first_reply_at=coalesce(first_reply_at, $12), last_inbound_at=$12,
         last_outbound_at=case when $13 then $12 else last_outbound_at end,
         closed_at=case when $14 then $12 else closed_at end
       where uid=$1`,
      [
        inv.uid,
        d.newState,
        d.reason ?? null,
        p.current_offer ?? null,
        p.final_fee ?? null,
        p.rounds ?? null,
        p.clarify_count ?? null,
        p.max_offered ?? null,
        p.mid_counter_used ?? null,
        p.highest_ask ?? null,
        p.opted_out ?? null,
        iso(now),
        sendsCreator,
        terminal,
      ],
    );
    const [updated] = await q.query<InviteRow>(`select * from invites where uid=$1`, [inv.uid]);

    if (d.email === "ESCALATION") {
      queued.push(await queueEscalation(q, updated, (d.reason ?? "OTHER_NOT_IN_BRIEF").split(","), quote, cls.proposed_fee_inr, now));
      if (config.sendHoldingNote && !updated.opted_out) queued.push(await queueCreatorEmail(q, updated, "HOLDING", null, now));
    } else if (sendsCreator) {
      const kind = d.email as CreatorKind;
      const fee = kind === "DECLINE_POLITE" ? null : (d.fee ?? updated.current_offer ?? updated.standard_fee);
      queued.push(await queueCreatorEmail(q, updated, kind, fee, now));
    }

    await logDecision(q, {
      invite_uid: inv.uid,
      at: now,
      trigger: "REPLY",
      rule: d.rule,
      classifier: cls,
      action: d.action,
      from_state: inv.state,
      to_state: d.newState,
      explanation: d.explanation,
    });

    const h: Record<string, number> = {};
    if (firstReply) {
      h.replies_total = 1;
      const since = inv.invited_at ? Math.max(0, Math.round((now.getTime() - new Date(inv.invited_at).getTime()) / 1000)) : 0;
      h.reply_seconds_total = since;
    }
    if (d.newState === "CONFIRMED") h.confirmed_total = 1;
    if (d.newState === "DECLINED") h.declined_total = 1;
    if (d.newState === "ESCALATED") h.escalated_total = 1;
    if (cls.price_stance === "PROPOSES_FEE" && cls.proposed_fee_inr && inv.standard_fee > 0) {
      h.ask_ratio_sum = cls.proposed_fee_inr / inv.standard_fee;
      h.ask_count = 1;
    }
    await bumpHistory(q, inv.creator_email, h);

    return {
      ...base,
      state_before: inv.state,
      state_after: d.newState,
      action: d.action,
      rule: d.rule,
      fee: d.newState === "CONFIRMED" ? (p.final_fee ?? null) : (d.fee ?? null),
      classification: cls,
      explanation: d.explanation,
    } as InboundResult;
  });

  await deliverQueued(queued, { useAi: input.useAi });
  if (result.batch_id) await maybeSendSummary(result.batch_id, now);
  return result;
}

// ---------------------------------------------------------------- timers

export interface TickResult {
  now: string;
  reminders: number;
  no_response: number;
  deadline_closed: number;
  summaries: number;
  retried: number;
}

export async function tick(opts: { now?: Date; batchId?: string | null; useAi?: boolean } = {}): Promise<TickResult> {
  const db = await getDb();
  const now = opts.now ?? new Date();
  const res: TickResult = { now: iso(now), reminders: 0, no_response: 0, deadline_closed: 0, summaries: 0, retried: 0 };
  const queued: string[] = [];

  const params: unknown[] = [];
  let scope = `b.status='RUNNING'`;
  if (opts.batchId) {
    params.push(opts.batchId);
    scope += ` and b.id::text=$1`;
  }
  const open = await db.query<InviteRow & { b_deadline: Date; b_rem: number; b_give: number }>(
    `select i.*, b.deadline_at as b_deadline, b.reminder_after_seconds as b_rem, b.give_up_after_seconds as b_give
     from invites i join batches b on b.id=i.batch_id
     where ${scope} and i.state in ('PENDING','INVITED','NEGOTIATING','CLARIFYING')`,
    params,
  );

  for (const row of open) {
    const deadline = new Date(row.b_deadline).getTime();
    const lastOut = row.last_outbound_at ? new Date(row.last_outbound_at).getTime() : 0;
    const silentFor = (now.getTime() - lastOut) / 1000;
    const inboundAfterOut = row.last_inbound_at && row.last_outbound_at && new Date(row.last_inbound_at) > new Date(row.last_outbound_at);
    let action: "DEADLINE" | "GIVE_UP" | "REMIND" | null = null;
    if (now.getTime() >= deadline) action = "DEADLINE";
    else if (!inboundAfterOut && row.reminder_count >= 1 && silentFor >= row.b_give) action = "GIVE_UP";
    else if (!inboundAfterOut && row.reminder_count === 0 && row.state !== "PENDING" && silentFor >= row.b_rem) action = "REMIND";
    if (!action) continue;

    await db.tx(async (q) => {
      // Re-check under lock: another tick may have handled it already.
      const [inv] = await q.query<InviteRow>(`select * from invites where uid=$1 for update skip locked`, [row.uid]);
      if (!inv || isTerminal(inv.state)) return;
      if (action === "REMIND" && inv.reminder_count !== 0) return;
      if (action === "GIVE_UP" && inv.reminder_count < 1) return;
      if (action === "DEADLINE" || action === "GIVE_UP") {
        await q.query(`update invites set state='NO_RESPONSE', reason=$2, closed_at=$3 where uid=$1`, [inv.uid, action === "DEADLINE" ? "DEADLINE" : "NO_REPLY_AFTER_REMINDER", iso(now)]);
        await logDecision(q, {
          invite_uid: inv.uid,
          at: now,
          trigger: "TIMER",
          rule: action === "DEADLINE" ? "R15" : "R14",
          action: "NO_RESPONSE",
          from_state: inv.state,
          to_state: "NO_RESPONSE",
          explanation:
            action === "DEADLINE"
              ? "The two-hour window closed before this invite was settled, so it is marked no response."
              : "No reply after one reminder, so the invite is marked no response and the creator will not be contacted again.",
        });
        if (action === "DEADLINE") res.deadline_closed++;
        else res.no_response++;
      } else {
        await q.query(`update invites set reminder_count=1, reminder_sent_at=$2, last_outbound_at=$2 where uid=$1 and reminder_count=0`, [inv.uid, iso(now)]);
        queued.push(await queueCreatorEmail(q, inv, "REMINDER", inv.current_offer ?? inv.standard_fee, now));
        await logDecision(q, { invite_uid: inv.uid, at: now, trigger: "TIMER", rule: "R13", action: "REMIND", from_state: inv.state, to_state: inv.state, explanation: "No reply yet, so we sent the one reminder the brief allows." });
        res.reminders++;
      }
    });
  }

  await deliverQueued(queued, { useAi: opts.useAi });

  // Retry messages stuck in QUEUED (e.g. a crash between commit and send).
  const stuck = await db.query<{ id: string }>(`select id from messages where delivery='QUEUED' and created_at < $1 limit 50`, [iso(new Date(Date.now() - 60_000))]);
  if (stuck.length) {
    await deliverQueued(stuck.map((s) => s.id), { useAi: false });
    res.retried = stuck.length;
  }

  const batches = await db.query<{ id: string }>(
    `select b.id from batches b where b.status='RUNNING' and b.summary_sent_at is null ${opts.batchId ? "and b.id::text=$1" : ""}`,
    opts.batchId ? [opts.batchId] : [],
  );
  for (const b of batches) if (await maybeSendSummary(b.id, now)) res.summaries++;
  return res;
}

// ---------------------------------------------------------------- summary

export function inviteSortKey(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

export function summaryLines(invites: Pick<InviteRow, "invite_id" | "state" | "final_fee">[]): string[] {
  return [...invites]
    .sort((a, b) => inviteSortKey(a.invite_id, b.invite_id))
    .map((i) => {
      const status = i.state === "CONFIRMED" ? "CONFIRMED" : i.state === "ESCALATED" ? "ESCALATED" : i.state === "DECLINED" ? "DECLINED" : "NO_RESPONSE";
      const fee = i.state === "CONFIRMED" && i.final_fee !== null ? String(Math.round(Number(i.final_fee))) : "-";
      return `${i.invite_id} | ${status} | ${fee}`;
    });
}

/** Sends the summary exactly once, when every invite in the batch is terminal. */
export async function maybeSendSummary(batchId: string, now: Date = new Date()): Promise<boolean> {
  const db = await getDb();
  const claimed = await db.query<BatchRow>(
    `update batches set summary_sent_at=$2, status='DONE'
     where id=$1 and summary_sent_at is null
       and not exists (select 1 from invites where batch_id=$1 and state in ('PENDING','INVITED','NEGOTIATING','CLARIFYING'))
       and exists (select 1 from invites where batch_id=$1)
     returning *`,
    [batchId, iso(now)],
  );
  const batch = claimed[0];
  if (!batch) return false;
  const invites = await db.query<InviteRow>(`select invite_id, state, final_fee, manager_email from invites where batch_id=$1`, [batchId]);
  const body = summaryLines(invites).join("\n");
  const managers = [...new Set(invites.map((i) => i.manager_email.toLowerCase()))];
  if (batch.uploader_email && !managers.includes(batch.uploader_email.toLowerCase())) managers.push(batch.uploader_email.toLowerCase());
  const id = await queueMessage(db, { batchId, kind: "SUMMARY", to: managers.join(","), subject: SUMMARY_SUBJECT, meta: { body }, at: now });
  await deliverQueued([id]);
  return true;
}
