// Real inbound email: polls the Gmail inbox (OAuth) for unread creator replies.
// Runs on every tick (external pinger, GitHub Actions worker, lazy dashboard views).
import { config } from "./config";
import { getDb } from "./db";
import { processReply, type InboundResult } from "./engine";
import { gmailConfigured, gmailGet, gmailListUnread, gmailMarkRead, type ReceivedEmail } from "./gmail";

export type { ReceivedEmail };

interface InboxProvider {
  list: () => Promise<string[]>;
  get: (id: string) => Promise<ReceivedEmail | null>;
  markRead: (id: string) => Promise<void>;
}
let providerOverride: InboxProvider | null = null;
/** Test hook: replace the inbox. */
export function setInboxProvider(p: InboxProvider | null) {
  providerOverride = p;
}

function provider(): InboxProvider | null {
  if (providerOverride) return providerOverride;
  if (!gmailConfigured()) return null;
  return { list: () => gmailListUnread(), get: gmailGet, markRead: gmailMarkRead };
}

/** Returns false when this provider id was already processed (duplicate delivery). */
export async function markWebhookProcessed(providerId: string): Promise<boolean> {
  const db = await getDb();
  const r = await db.query(`insert into processed_webhooks (provider_id) values ($1) on conflict (provider_id) do nothing returning provider_id`, [providerId]);
  return r.length > 0;
}

/** True for emails this app sent (e.g. a summary to a manager who is also the sender). */
async function isOurOwnMessage(mail: ReceivedEmail): Promise<boolean> {
  const db = await getDb();
  const params = [mail.message_id ?? "", mail.id];
  const r = await db.query(`select 1 from messages where direction='OUT' and (message_id_header=$1 or provider_id=$2) limit 1`, params);
  return r.length > 0;
}

async function unmark(providerId: string) {
  const db = await getDb();
  await db.query(`delete from processed_webhooks where provider_id=$1`, [providerId]);
}

export async function processReceivedEmail(mail: ReceivedEmail): Promise<InboundResult> {
  return processReply({
    from: mail.from,
    subject: mail.subject,
    text: mail.text ?? "",
    html: mail.html,
    message_id: mail.message_id,
    in_reply_to: mail.in_reply_to,
    references: mail.references,
    thread_id: mail.threadId,
    provider_id: mail.id,
  });
}

export interface PollResult {
  enabled: boolean;
  seen: number;
  processed: number;
  duplicates: number;
  failed: number;
}

/** Each Gmail message is processed once (dedupe table), then marked read. */
export async function pollInbox(): Promise<PollResult> {
  const p = config.pollInbox ? provider() : null;
  const out: PollResult = { enabled: !!p, seen: 0, processed: 0, duplicates: 0, failed: 0 };
  if (!p) return out;
  let ids: string[] = [];
  try {
    ids = await p.list();
  } catch (e) {
    console.warn(`[inbox] list failed: ${(e as Error)?.message?.slice(0, 40)}`);
    return out;
  }
  out.seen = ids.length;
  for (const id of ids) {
    const key = `gmail:${id}`;
    if (!(await markWebhookProcessed(key))) {
      out.duplicates++;
      continue;
    }
    try {
      const mail = await p.get(id);
      const own = mail ? await isOurOwnMessage(mail) : false;
      const result = mail && !own ? await processReceivedEmail(mail) : null;
      // Only touch mail that belongs to the Deal Desk; anything else stays unread for the human.
      if (own || result?.matched_invite) await p.markRead(id).catch(() => undefined);
      out.processed++;
    } catch (e) {
      console.warn(`[inbox] message failed: ${(e as Error)?.name}`);
      await unmark(key); // retry on the next poll
      out.failed++;
    }
  }
  return out;
}

let lastPoll = 0;
/** Poll at most once per `minMs` per server instance (used by dashboard views). */
export async function pollInboxThrottled(minMs = 20_000): Promise<PollResult | null> {
  if (Date.now() - lastPoll < minMs) return null;
  lastPoll = Date.now();
  return pollInbox();
}
