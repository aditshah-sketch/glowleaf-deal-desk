
import { config } from "@/lib/config";
import { errorJson, json, later, safe } from "@/lib/http";
import { markWebhookProcessed, processReceivedEmail } from "@/lib/inbound";
import { claimEvent, dispatchWorker, enqueue, finishEvent } from "@/lib/queue";

export const maxDuration = 60;

export const POST = safe(async (req: Request) => {
  const payload = await req.text();
  const secret = config.resendWebhookSecret;
  if (!secret) return errorJson(503, "WEBHOOK_NOT_CONFIGURED", "RESEND_WEBHOOK_SECRET is not set.");
  const id = req.headers.get("svix-id") ?? "";
  const timestamp = req.headers.get("svix-timestamp") ?? "";
  const signature = req.headers.get("svix-signature") ?? "";
  let event: { type?: string; data?: { email_id?: string } };
  try {
    const { Resend } = await import("resend");
    const resend = new Resend(config.resendApiKey || "re_unused");
    event = resend.webhooks.verify({ payload, headers: { id, timestamp, signature }, webhookSecret: secret }) as typeof event;
  } catch {
    return errorJson(401, "BAD_SIGNATURE", "Webhook signature could not be verified.");
  }
  if (event?.type !== "email.received" || !event.data?.email_id) return json({ ok: true, ignored: event?.type ?? "unknown" });
  const emailId = event.data.email_id;
  if (!(await markWebhookProcessed(emailId))) return json({ ok: true, duplicate: true });

  const eventId = await enqueue("RESEND_RECEIVED", { email_id: emailId });
  if (!(await claimEvent(eventId))) return json({ ok: true, queued: true });
  try {
    const r = await processReceivedEmail(emailId);
    await finishEvent(eventId, true);
    return json({ ok: true, matched_invite: r?.matched_invite ?? null, state_after: r?.state_after ?? null, action: r?.action ?? null });
  } catch {
    // Leave it for the GitHub Actions worker to retry.
    await finishEvent(eventId, false);
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    await db.query(`update events set status='PENDING' where id=$1 and attempts < 3`, [eventId]);
    later(() => dispatchWorker("webhook-retry"));
    return json({ ok: true, queued: true }, 202);
  }
});
