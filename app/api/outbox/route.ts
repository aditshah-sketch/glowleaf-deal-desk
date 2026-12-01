import { getDb } from "@/lib/db";
import { tick, type MessageRow } from "@/lib/engine";
import { errorJson, json, safe } from "@/lib/http";
import { pollInboxThrottled } from "@/lib/inbound";
import { publicMessage } from "@/lib/summary";

export const maxDuration = 60;

export const GET = safe(async (req: Request) => {
  const url = new URL(req.url);
  const batchId = url.searchParams.get("batch_id");
  if (batchId && !/^[0-9a-f-]{36}$/i.test(batchId)) return errorJson(400, "BAD_BATCH_ID", "batch_id must be a UUID.");
  const db = await getDb();
  if (batchId && url.searchParams.get("tick") !== "0") {
    await pollInboxThrottled();
    await tick({ batchId, useAi: false });
  }
  const withBody = url.searchParams.get("body") !== "0";
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 200) || 200));
  const rows = batchId
    ? await db.query<MessageRow>(`select * from messages where direction='OUT' and batch_id=$1 order by created_at asc, (kind = 'SUMMARY') asc, subject asc`, [batchId])
    : await db.query<MessageRow>(`select * from messages where direction='OUT' order by created_at desc limit $1`, [limit]);
  return json({ ok: true, count: rows.length, emails: rows.map((m) => publicMessage(m, withBody)) });
});
