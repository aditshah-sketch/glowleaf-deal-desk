import { config } from "@/lib/config";
import { tick } from "@/lib/engine";
import { errorJson, hasCronSecret, json, safe } from "@/lib/http";
import { drain } from "@/lib/queue";
import { pollInbox } from "@/lib/inbound";
import { isTestOnlyBatch, testOnlyRunningBatches } from "@/lib/timetravel";

export const maxDuration = 300;

async function run(req: Request, body: Record<string, unknown>) {
  const url = new URL(req.url);
  const ff = Number(body.fast_forward_seconds ?? url.searchParams.get("fast_forward_seconds") ?? 0);
  const batchId = (body.batch_id ?? url.searchParams.get("batch_id") ?? null) as string | null;
  if (batchId && !/^[0-9a-f-]{36}$/i.test(batchId)) return errorJson(400, "BAD_BATCH_ID", "batch_id must be a UUID.");
  if (!Number.isFinite(ff) || ff < 0 || ff > 7 * 24 * 3600) return errorJson(400, "BAD_FAST_FORWARD", "fast_forward_seconds must be between 0 and 604800.");
  if (ff > 0) {
    if (!config.allowTimeTravel) return errorJson(403, "TIME_TRAVEL_DISABLED", "Time travel is turned off.");
    if (config.timeTravelRequiresSecret && !hasCronSecret(req)) return errorJson(401, "BAD_SECRET", "x-cron-secret is required for time travel.");
  }
  const now = new Date(Date.now() + ff * 1000);

  // Fast-forward only rushes campaigns whose recipients are all test addresses,
  // unless the caller holds the cron secret (scripted tests).
  if (ff > 0 && !hasCronSecret(req)) {
    if (batchId) {
      if (!(await isTestOnlyBatch(batchId))) {
        return errorJson(
          403,
          "TIME_TRAVEL_REAL_RECIPIENTS",
          "This campaign emails real people, so its clock can't be moved forward. Time travel only works for campaigns that use test addresses (example.com, .test).",
        );
      }
    } else {
      const ids = await testOnlyRunningBatches();
      const totals = { now: now.toISOString(), reminders: 0, no_response: 0, deadline_closed: 0, summaries: 0, retried: 0 };
      for (const id of ids) {
        const r = await tick({ now, batchId: id });
        totals.reminders += r.reminders;
        totals.no_response += r.no_response;
        totals.deadline_closed += r.deadline_closed;
        totals.summaries += r.summaries;
        totals.retried += r.retried;
      }
      return json({ ok: true, fast_forward_seconds: ff, ...totals, batches_moved: ids.length, inbox: null, drained: { processed: 0, failed: 0 } });
    }
  }

  const inbox = ff > 0 ? null : await pollInbox(); // read real replies before timers fire
  const result = await tick({ now, batchId });
  const drained = ff > 0 ? { processed: 0, failed: 0 } : await drain(10);
  return json({ ok: true, fast_forward_seconds: ff, ...result, inbox, drained });
}

export const POST = safe(async (req: Request) => {
  let body: Record<string, unknown> = {};
  try {
    const t = await req.text();
    body = t ? JSON.parse(t) : {};
  } catch {
    return errorJson(400, "BAD_JSON", "Body must be JSON, e.g. { \"fast_forward_seconds\": 3000 }.");
  }
  return run(req, body ?? {});
});

// Vercel Cron calls GET with Authorization: Bearer CRON_SECRET.
export const GET = safe(async (req: Request) => run(req, {}));
