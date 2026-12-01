import { json } from "@/lib/http";
import { config } from "@/lib/config";

export async function GET() {
  return json({
    ok: true,
    service: "glowleaf-deal-desk",
    email_mode: config.emailMode,
    ai: config.aiDisabled ? "off" : "on",
    db: config.databaseUrl ? "postgres" : "local",
    time: new Date().toISOString(),
  });
}
