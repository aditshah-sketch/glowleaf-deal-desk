import { config } from "@/lib/config";
import { json, safe } from "@/lib/http";
import { readRoster } from "@/lib/input";
import { validateRoster } from "@/lib/validate";

// Dry run: same checks as upload, nothing saved or sent.
export const POST = safe(async (req: Request) => {
  const input = await readRoster(req);
  if ("status" in input) return json({ ok: false, errors: input.errors }, input.status);
  const v = validateRoster(input.raw, { strictCreatorEmail: config.strictCreatorEmail });
  if (!v.ok) return json({ ok: false, errors: v.errors }, 422);
  return json({
    ok: true,
    summary: {
      creators: v.creators.length,
      invites: v.invitations.length,
      invite_ids: v.invitations.map((i) => i.invite_id),
      managers: v.managerEmails,
    },
  });
});
