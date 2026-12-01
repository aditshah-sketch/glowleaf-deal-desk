
import { config } from "@/lib/config";
import { createBatch, sendFileProblemEmail } from "@/lib/engine";
import { json, later, safe } from "@/lib/http";
import { parseMode, parsePositiveInt, readRoster } from "@/lib/input";
import { dispatchWorker, enqueue } from "@/lib/queue";
import { describeErrors, isEmail, validateRoster } from "@/lib/validate";

export const maxDuration = 300;

export const POST = safe(async (req: Request) => {
  const input = await readRoster(req);
  const fields = "status" in input ? input.fields : input.fields;
  const uploader = (fields.uploader_email || fields.manager_email || "").trim().toLowerCase();
  const uploaderOk = uploader && isEmail(uploader) ? uploader : null;

  if ("status" in input) {
    // Unreadable file: tell the uploader if we know who they are. Never contact creators.
    if (uploaderOk && input.status !== 400) await sendFileProblemEmail([uploaderOk], input.filename, describeErrors(input.errors));
    return json({ ok: false, errors: input.errors }, input.status);
  }

  const v = validateRoster(input.raw, { strictCreatorEmail: config.strictCreatorEmail });
  if (!v.ok) {
    const to = [...v.managerEmails, ...(uploaderOk ? [uploaderOk] : [])];
    const notified = to.length ? await sendFileProblemEmail(to, input.filename, describeErrors(v.errors)) : null;
    return json({ ok: false, errors: v.errors, manager_notified: !!notified, creators_emailed: 0 }, 422);
  }

  const timing = config.allowTimingOverride
    ? {
        reminderAfterSeconds: parsePositiveInt(fields.reminder_after_seconds) ?? undefined,
        giveUpAfterSeconds: parsePositiveInt(fields.give_up_after_seconds) ?? undefined,
        deadlineSeconds: parsePositiveInt(fields.deadline_seconds) ?? undefined,
      }
    : {};

  const { batch, invites } = await createBatch(v.creators, v.invitations, {
    mode: parseMode(fields.mode),
    uploaderEmail: uploaderOk,
    targetSlots: parsePositiveInt(fields.target_slots),
    sourceFilename: input.filename,
    ...timing,
  });
  await enqueue("PROCESS_UPLOAD", { batch_id: batch.id }, "DONE");
  later(() => dispatchWorker("upload"));

  return json({
    ok: true,
    batch_id: batch.id,
    mode: batch.mode,
    deadline_at: batch.deadline_at,
    invites: invites.map((i) => ({ invite_id: i.invite_id, creator_id: i.creator_id, state: i.state })),
  });
});
