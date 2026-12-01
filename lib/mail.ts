// Mail adapter. EMAIL_MODE=log stores only. Reserved test domains are never sent to.
import { config } from "./config";

export type Delivery = "SENT" | "SIMULATED" | "SKIPPED_SUPPRESSED" | "FAILED";

export interface OutgoingMail {
  idempotencyKey: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  messageId: string;
  inReplyTo?: string | null;
  references?: string[];
}

export interface SendResult {
  delivery: Delivery;
  providerId: string | null;
  note?: string;
}

const RESERVED = [/\.test$/i, /\.example$/i, /\.invalid$/i, /\.localhost$/i, /(^|\.)example\.(com|org|net)$/i];

export function isReservedDomain(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  return !domain || RESERVED.some((r) => r.test(domain));
}

function allowedLive(email: string): boolean {
  const list = config.liveSendAllowlist;
  if (list.length === 0) return true;
  const e = email.toLowerCase();
  const domain = e.split("@")[1] ?? "";
  return list.some((a) => a === e || a === domain || (a.startsWith("@") && a.slice(1) === domain));
}

export function mailDomain(): string {
  const m = config.mailFrom.match(/@([^>\s]+)/);
  return m ? m[1] : "glowleaf.test";
}

export function newMessageId(seed: string): string {
  return `<${seed}@${mailDomain()}>`;
}

/** Test hook to observe live sends without the network. */
type Sender = (m: OutgoingMail) => Promise<{ id: string }>;
let senderOverride: Sender | null = null;
export function setSender(fn: Sender | null) {
  senderOverride = fn;
}

export async function sendMail(m: OutgoingMail): Promise<SendResult> {
  const recipients = m.to.filter(Boolean);
  const live = recipients.filter((r) => !isReservedDomain(r) && allowedLive(r));
  if (config.emailMode !== "live" || live.length === 0 || (!config.resendApiKey && !senderOverride)) {
    return { delivery: "SIMULATED", providerId: null, note: config.emailMode !== "live" ? "log mode" : "reserved or not allowlisted" };
  }
  const headers: Record<string, string> = { "Message-ID": m.messageId };
  if (m.inReplyTo) headers["In-Reply-To"] = m.inReplyTo;
  if (m.references?.length) headers["References"] = m.references.join(" ");
  try {
    if (senderOverride) {
      const r = await senderOverride({ ...m, to: live });
      return { delivery: "SENT", providerId: r.id };
    }
    const { Resend } = await import("resend");
    const resend = new Resend(config.resendApiKey);
    const { data, error } = await resend.emails.send(
      {
        from: config.mailFrom,
        to: live,
        subject: m.subject,
        text: m.text,
        html: m.html,
        replyTo: config.replyTo || undefined,
        headers,
      },
      { idempotencyKey: m.idempotencyKey },
    );
    if (error || !data) {
      console.warn(`[mail] send failed: ${error?.name ?? "unknown"}`);
      return { delivery: "FAILED", providerId: null, note: error?.name };
    }
    return { delivery: "SENT", providerId: data.id };
  } catch (e) {
    console.warn(`[mail] send threw: ${(e as Error)?.name}`);
    return { delivery: "FAILED", providerId: null };
  }
}
