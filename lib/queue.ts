// Work queue (events table) + GitHub Actions dispatch for hybrid processing.
import { config } from "./config";
import { getDb } from "./db";
import { processReply, tick, type InboundInput } from "./engine";
import { processReceivedEmail } from "./inbound";

export type EventType = "PROCESS_UPLOAD" | "PROCESS_REPLY" | "TICK" | "RESEND_RECEIVED";

export async function enqueue(type: EventType, payload: Record<string, unknown>, status: "PENDING" | "DONE" = "PENDING"): Promise<number> {
  const db = await getDb();
  const [r] = await db.query<{ id: number }>(`insert into events (type, payload, status) values ($1,$2,$3) returning id::int as id`, [type, JSON.stringify(payload), status]);
  return r.id;
}

/** Claims one specific event (inline path). Returns false if someone else has it. */
export async function claimEvent(id: number): Promise<boolean> {
  const db = await getDb();
  const r = await db.query(`update events set status='RUNNING', locked_at=now(), attempts=attempts+1 where id=$1 and status='PENDING' returning id`, [id]);
  return r.length > 0;
}

export async function finishEvent(id: number, ok: boolean) {
  const db = await getDb();
  await db.query(`update events set status=$2 where id=$1`, [id, ok ? "DONE" : "FAILED"]);
}

type Handler = (payload: Record<string, unknown>) => Promise<void>;

export const handlers: Partial<Record<EventType, Handler>> = {
  PROCESS_REPLY: async (p) => {
    await processReply(p as unknown as InboundInput);
  },
  RESEND_RECEIVED: async (p) => {
    await processReceivedEmail(String(p.email_id));
  },
  TICK: async () => {
    await tick();
  },
};

export function registerHandler(type: EventType, h: Handler) {
  handlers[type] = h;
}

/** Worker loop: claims leftover events with SKIP LOCKED so each runs once. */
export async function drain(limit = 25): Promise<{ processed: number; failed: number }> {
  const db = await getDb();
  let processed = 0;
  let failed = 0;
  // Release events stuck RUNNING for over 5 minutes (crashed worker), up to 3 attempts.
  await db.query(`update events set status='PENDING' where status='RUNNING' and locked_at < now() - interval '5 minutes' and attempts < 3`);
  for (let i = 0; i < limit; i++) {
    const claimed = await db.tx(async (q) => {
      const rows = await q.query<{ id: number; type: EventType; payload: Record<string, unknown> }>(
        `select id::int as id, type, payload from events where status='PENDING' and created_at < now() - interval '20 seconds'
         order by id limit 1 for update skip locked`,
      );
      if (!rows[0]) return null;
      await q.query(`update events set status='RUNNING', locked_at=now(), attempts=attempts+1 where id=$1`, [rows[0].id]);
      return rows[0];
    });
    if (!claimed) break;
    const h = handlers[claimed.type];
    try {
      if (h) await h(claimed.payload);
      await finishEvent(claimed.id, true);
      processed++;
    } catch (e) {
      console.warn(`[queue] event ${claimed.id} ${claimed.type} failed: ${(e as Error)?.name}`);
      await finishEvent(claimed.id, false);
      failed++;
    }
  }
  return { processed, failed };
}

/** Fire-and-forget nudge to the GitHub Actions engine worker. */
export async function dispatchWorker(reason: string): Promise<void> {
  if (config.processingMode !== "hybrid" || !config.githubRepo || !config.githubDispatchToken) return;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    await fetch(`https://api.github.com/repos/${config.githubRepo}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.githubDispatchToken}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "glowleaf-deal-desk",
      },
      body: JSON.stringify({ event_type: "process", client_payload: { reason } }),
      signal: ctrl.signal,
    }).finally(() => clearTimeout(t));
  } catch {
    /* best effort */
  }
}
