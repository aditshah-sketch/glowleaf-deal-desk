// Mail adapter (Gmail API over OAuth). EMAIL_MODE=log stores only.
// Reserved test domains are never sent to.
import { config } from "./config";
import { gmailConfigured, gmailSend } from "./gmail";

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
  threadId?: string | null;
}

export interface SendResult {
  delivery: Delivery;
  providerId: string | null;
  threadId?: string | null;
  messageIdHeader?: string | null;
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
  const base = e.replace(/\+[^@]*@/, "@"); // name+tag@x → name@x
  return list.some((a) => a === e || a === base || a === domain || (a.startsWith("@") && a.slice(1) === domain));
}

export function mailDomain(): string {
  const m = config.mailFrom.match(/@([^>\s]+)/);
  return m ? m[1] : "glowleaf.test";
}

export function newMessageId(seed: string): string {
  return `<${seed}@${mailDomain()}>`;
}

/** Test hook to observe live sends without the network. */
type Sender = (m: OutgoingMail) => Promise<{ id: string; threadId?: string }>;
let senderOverride: Sender | null = null;
export function setSender(fn: Sender | null) {
  senderOverride = fn;
}

export async function sendMail(m: OutgoingMail): Promise<SendResult> {
  const recipients = m.to.filter(Boolean);
  const live = recipients.filter((r) => !isReservedDomain(r) && allowedLive(r));
  if (config.emailMode !== "live" || live.length === 0 || (!gmailConfigured() && !senderOverride)) {
    return { delivery: "SIMULATED", providerId: null, note: config.emailMode !== "live" ? "log mode" : "reserved or not allowlisted" };
  }
  try {
    if (senderOverride) {
      const r = await senderOverride({ ...m, to: live });
      return { delivery: "SENT", providerId: r.id, threadId: r.threadId ?? null };
    }
    const r = await gmailSend({
      from: config.mailFrom,
      to: live,
      subject: m.subject,
      text: m.text,
      html: m.html,
      messageId: m.messageId,
      inReplyTo: m.inReplyTo,
      references: m.references,
      replyTo: config.replyTo || null,
      threadId: m.threadId,
    });
    return { delivery: "SENT", providerId: r.id, threadId: r.threadId, messageIdHeader: r.messageIdHeader };
  } catch (e) {
    console.warn(`[mail] send failed: ${(e as Error)?.message?.slice(0, 40)}`);
    return { delivery: "FAILED", providerId: null };
  }
}
