import { json } from "@/lib/http";
import { config } from "@/lib/config";

export async function GET() {
  return json({
    ok: true,
    service: "glowleaf-deal-desk",
    email_mode: config.emailMode,
    live_send_allowlist: config.liveSendAllowlist.length, // 0 = any real address (test domains are never sent)
    ai: config.aiDisabled ? "off" : "on",
    db: config.databaseUrl ? "postgres" : "local",
    time: new Date().toISOString(),
  });
}
