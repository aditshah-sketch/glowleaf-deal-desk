import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { tick, type MessageRow } from "@/lib/engine";
import { errorJson, json, safe } from "@/lib/http";
import { pollInboxThrottled } from "@/lib/inbound";
import { isTestOnlyBatch } from "@/lib/timetravel";
import { computeStats, getBatch, publicInvite, publicMessage } from "@/lib/summary";

export const maxDuration = 60;

export const GET = safe(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const include = new Set((url.searchParams.get("include") ?? "").split(",").map((s) => s.trim()));
  let r = await getBatch(id);
  if (!r) return errorJson(404, "NOT_FOUND", "No batch with that id.");
  // Lazy timer: keeps the board current even if no external pinger is set up.
  if (r.batch.status === "RUNNING" && url.searchParams.get("tick") !== "0") {
    await pollInboxThrottled();
    await tick({ batchId: id, useAi: false });
    r = (await getBatch(id))!;
  }
  const db = await getDb();
  const out: Record<string, unknown> = {
    ok: true,
    batch: r.batch,
    invites: r.invites.map(publicInvite),
    stats: computeStats(r.batch, r.invites, config.keenSeconds),
    time_travel_allowed: config.allowTimeTravel && (await isTestOnlyBatch(id)),
  };
  if (include.has("messages")) {
    const msgs = await db.query<MessageRow>(`select * from messages where batch_id=$1 order by created_at asc`, [id]);
    out.messages = msgs.map((m) => publicMessage(m, true));
  }
  if (include.has("decisions")) {
    out.decisions = await db.query(
      `select d.id, d.invite_uid, i.invite_id, d.at, d.trigger, d.rule, d.action, d.from_state, d.to_state, d.explanation, d.classifier
       from decisions d join invites i on i.uid=d.invite_uid where i.batch_id=$1 order by d.at asc`,
      [id],
    );
  }
  return json(out);
});
