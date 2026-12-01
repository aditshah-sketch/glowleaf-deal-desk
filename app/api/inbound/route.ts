import { z } from "zod";
import { config } from "@/lib/config";
import { processReply } from "@/lib/engine";
import { errorJson, json, safe } from "@/lib/http";
import { enqueue, finishEvent, claimEvent } from "@/lib/queue";

export const maxDuration = 60;

const Body = z.object({
  from: z.string().min(3).max(320),
  subject: z.string().max(500).optional().default(""),
  text: z.string().max(20000).optional().default(""),
  html: z.string().max(100000).nullable().optional(),
  message_id: z.string().max(500).nullable().optional(),
  in_reply_to: z.string().max(500).nullable().optional(),
  references: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  invite_uid: z.string().uuid().nullable().optional(),
});

// Simulated creator reply (same path a real Resend webhook takes).
export const POST = safe(async (req: Request) => {
  if (!config.allowSimulatedReplies) return errorJson(403, "DISABLED", "Simulated replies are turned off.");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return errorJson(400, "BAD_JSON", "Send JSON: { from, subject, text }.");
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return json(
      { ok: false, errors: parsed.error.issues.map((i) => ({ code: "INVALID_FIELD", field: i.path.join("."), message: i.message })) },
      400,
    );
  }
  if (!parsed.data.text?.trim() && !parsed.data.html?.trim()) return errorJson(400, "EMPTY_REPLY", "The reply has no text.");
  const eventId = await enqueue("PROCESS_REPLY", parsed.data as Record<string, unknown>);
  await claimEvent(eventId);
  try {
    const r = await processReply(parsed.data);
    await finishEvent(eventId, true);
    return json(r);
  } catch (e) {
    await finishEvent(eventId, false);
    throw e;
  }
});
