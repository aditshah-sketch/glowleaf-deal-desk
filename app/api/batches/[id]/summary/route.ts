import { errorJson, json, safe } from "@/lib/http";
import { batchSummary } from "@/lib/summary";

export const GET = safe(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const s = await batchSummary(id);
  if (!s) return errorJson(404, "NOT_FOUND", "No batch with that id.");
  const format = new URL(req.url).searchParams.get("format");
  if (!s.sent) {
    if (format === "json") return json({ ok: false, sent: false, preview: s.lines, errors: [{ code: "NOT_READY", message: "The summary has not been sent yet." }] }, 404);
    return new Response("The summary has not been sent yet.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  if (format === "json") return json({ ok: true, sent: true, subject: "Creator outreach summary", sent_at: s.batch.summary_sent_at, lines: s.lines, invites: s.invites });
  return new Response(s.lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
});
