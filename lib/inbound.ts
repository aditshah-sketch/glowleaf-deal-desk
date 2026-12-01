// Real inbound email: Resend webhook carries metadata only, so we fetch the body.
import { config } from "./config";
import { getDb } from "./db";
import { processReply, type InboundResult } from "./engine";

export interface ReceivedEmail {
  from: string;
  subject: string;
  text: string | null;
  html: string | null;
  message_id: string | null;
  headers: Record<string, string>;
}

type Fetcher = (emailId: string) => Promise<ReceivedEmail | null>;
let fetcherOverride: Fetcher | null = null;
export function setReceivedFetcher(fn: Fetcher | null) {
  fetcherOverride = fn;
}

export async function fetchReceived(emailId: string): Promise<ReceivedEmail | null> {
  if (fetcherOverride) return fetcherOverride(emailId);
  if (!config.resendApiKey) return null;
  const { Resend } = await import("resend");
  const resend = new Resend(config.resendApiKey);
  const { data, error } = await resend.emails.receiving.get(emailId);
  if (error || !data) return null;
  return { from: data.from, subject: data.subject, text: data.text, html: data.html, message_id: data.message_id, headers: data.headers ?? {} };
}

/** Returns false when this provider id was already processed (duplicate delivery). */
export async function markWebhookProcessed(providerId: string): Promise<boolean> {
  const db = await getDb();
  const r = await db.query(`insert into processed_webhooks (provider_id) values ($1) on conflict (provider_id) do nothing returning provider_id`, [providerId]);
  return r.length > 0;
}

export async function processReceivedEmail(emailId: string): Promise<InboundResult | null> {
  const mail = await fetchReceived(emailId);
  if (!mail) throw new Error("RECEIVED_EMAIL_UNAVAILABLE");
  const h = Object.fromEntries(Object.entries(mail.headers).map(([k, v]) => [k.toLowerCase(), v]));
  return processReply({
    from: mail.from,
    subject: mail.subject,
    text: mail.text ?? "",
    html: mail.html,
    message_id: mail.message_id ?? h["message-id"] ?? null,
    in_reply_to: h["in-reply-to"] ?? null,
    references: h["references"] ?? null,
    provider_id: emailId,
  });
}
