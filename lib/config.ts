// Central, env-driven configuration. Every default keeps the brief's behaviour.

function num(name: string, def: number): number {
  const v = process.env[name];
  if (v === undefined || v.trim() === "") return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function bool(name: string, def: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v.trim() === "") return def;
  return ["1", "true", "yes", "on"].includes(v.trim().toLowerCase());
}

function str(name: string, def = ""): string {
  const v = process.env[name];
  return v === undefined || v.trim() === "" ? def : v.trim();
}

export const config = {
  get databaseUrl() {
    return str("DATABASE_URL");
  },
  get geminiApiKey() {
    return str("GEMINI_API_KEY");
  },
  get geminiModel() {
    return str("GEMINI_MODEL", "gemini-3.5-flash-lite");
  },
  get geminiFallbackModel() {
    return str("GEMINI_FALLBACK_MODEL", "gemini-flash-lite-latest");
  },
  get aiDisabled() {
    return bool("AI_DISABLED", false) || !this.geminiApiKey;
  },
  get googleClientId() {
    return str("GOOGLE_CLIENT_ID");
  },
  get googleClientSecret() {
    return str("GOOGLE_CLIENT_SECRET");
  },
  get googleRefreshToken() {
    return str("GOOGLE_REFRESH_TOKEN");
  },
  get gmailSender() {
    return str("GMAIL_SENDER");
  },
  get mailFrom() {
    const sender = this.gmailSender || "partnerships@glowleaf.test";
    return str("MAIL_FROM", `Glowleaf Partnerships <${sender}>`);
  },
  get replyTo() {
    return str("REPLY_TO_ADDRESS", "");
  },
  get pollInbox() {
    return bool("POLL_INBOX", true);
  },
  get emailMode(): "live" | "log" {
    return str("EMAIL_MODE", "log") === "live" ? "live" : "log";
  },
  get liveSendAllowlist(): string[] {
    return str("LIVE_SEND_ALLOWLIST")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  },
  get cronSecret() {
    return str("CRON_SECRET");
  },
  get processingMode(): "hybrid" | "inline" {
    return str("PROCESSING_MODE", "hybrid") === "inline" ? "inline" : "hybrid";
  },
  get githubRepo() {
    return str("GITHUB_REPO");
  },
  get githubDispatchToken() {
    return str("GITHUB_DISPATCH_TOKEN");
  },
  get reminderAfterSeconds() {
    return num("REMINDER_AFTER_SECONDS", 2700);
  },
  get giveUpAfterSeconds() {
    return num("GIVE_UP_AFTER_SECONDS", 2700);
  },
  get summaryDeadlineSeconds() {
    return num("SUMMARY_DEADLINE_SECONDS", 7200);
  },
  get maxRounds() {
    return num("MAX_ROUNDS", 3);
  },
  get keenSeconds() {
    return num("KEEN_SECONDS", 900);
  },
  get sendHoldingNote() {
    return bool("SEND_HOLDING_NOTE", false);
  },
  get strictCreatorEmail() {
    return bool("STRICT_CREATOR_EMAIL", true);
  },
  get globalSuppression() {
    return bool("GLOBAL_SUPPRESSION", false);
  },
  get allowSimulatedReplies() {
    return bool("ALLOW_SIMULATED_REPLIES", true);
  },
  get allowTimeTravel() {
    return bool("ALLOW_TIME_TRAVEL", true);
  },
  get timeTravelRequiresSecret() {
    return bool("TIME_TRAVEL_REQUIRES_SECRET", false);
  },
  get allowTimingOverride() {
    return bool("ALLOW_TIMING_OVERRIDE", true);
  },
  get maxUploadBytes() {
    return num("MAX_UPLOAD_BYTES", 2 * 1024 * 1024);
  },
};

export const TERMINAL_STATES = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"] as const;
export const OPEN_STATES = ["PENDING", "INVITED", "NEGOTIATING", "CLARIFYING"] as const;
