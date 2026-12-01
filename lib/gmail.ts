// Gmail API over OAuth 2.0 (refresh token). Sends mail and reads replies from the inbox.
// Plain fetch, no SDK. Scopes: gmail.send + gmail.modify (read and mark as read).
import { config } from "./config";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.modify"];

let cached: { token: string; exp: number } | null = null;

export function gmailConfigured(): boolean {
  return !!(config.googleClientId && config.googleClientSecret && config.googleRefreshToken);
}

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      refresh_token: config.googleRefreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`GMAIL_TOKEN_${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(`${API}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${await accessToken()}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`GMAIL_${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

// ---------------------------------------------------------------- MIME

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const b64url = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** RFC 2047 for non-ASCII header values (× and ₹ in subjects). */
export function encodeHeader(v: string): string {
  return /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`;
}
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n").trim();

export interface MimeInput {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  messageId: string;
  inReplyTo?: string | null;
  references?: string[];
  replyTo?: string | null;
}

export function buildMime(m: MimeInput): string {
  const boundary = `gl_${Math.random().toString(36).slice(2)}`;
  const h = [
    `From: ${m.from}`,
    `To: ${m.to.join(", ")}`,
    `Subject: ${encodeHeader(m.subject)}`,
    `Message-ID: ${m.messageId}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`] : []),
    ...(m.references?.length ? [`References: ${m.references.join(" ")}`] : []),
    ...(m.replyTo ? [`Reply-To: ${m.replyTo}`] : []),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  return [
    ...h,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(m.text)),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(m.html)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

// ---------------------------------------------------------------- send

export async function gmailSend(m: MimeInput & { threadId?: string | null }): Promise<{ id: string; threadId: string; messageIdHeader: string | null }> {
  const sent = await api<{ id: string; threadId: string }>(`/messages/send`, {
    method: "POST",
    body: JSON.stringify({ raw: b64url(buildMime(m)), ...(m.threadId ? { threadId: m.threadId } : {}) }),
  });
  // Gmail may rewrite Message-ID; read back the real one so replies thread correctly.
  let messageIdHeader: string | null = null;
  try {
    const meta = await api<GmailMessage>(`/messages/${sent.id}?format=metadata&metadataHeaders=Message-ID`);
    messageIdHeader = header(meta, "message-id");
  } catch {
    /* keep ours */
  }
  return { id: sent.id, threadId: sent.threadId, messageIdHeader };
}

// ---------------------------------------------------------------- read

interface Part {
  mimeType?: string;
  body?: { data?: string };
  parts?: Part[];
  headers?: { name: string; value: string }[];
}
interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  payload?: Part;
}

function header(m: GmailMessage, name: string): string | null {
  const h = m.payload?.headers?.find((x) => x.name.toLowerCase() === name);
  return h ? h.value : null;
}

function decode(data?: string): string {
  if (!data) return "";
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function findPart(p: Part | undefined, mime: string): string | null {
  if (!p) return null;
  if (p.mimeType === mime && p.body?.data) return decode(p.body.data);
  for (const c of p.parts ?? []) {
    const r = findPart(c, mime);
    if (r) return r;
  }
  return null;
}

export interface ReceivedEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  text: string | null;
  html: string | null;
  message_id: string | null;
  in_reply_to: string | null;
  references: string | null;
}

/** Unread mail in the inbox, oldest first. Skips bounces. */
export async function gmailListUnread(max = 25): Promise<string[]> {
  // Our own outbound mail is filtered by Message-ID in the poller, so a creator replying from the
  // same account (e.g. a test) is still picked up.
  // Only threads that look like ours, so a shared inbox is left alone.
  const q = encodeURIComponent("in:inbox is:unread newer_than:3d subject:(Glowleaf OR INV) -from:mailer-daemon -from:noreply -from:no-reply");
  const r = await api<{ messages?: { id: string }[] }>(`/messages?q=${q}&maxResults=${max}`);
  return (r.messages ?? []).map((m) => m.id).reverse();
}

export async function gmailGet(id: string): Promise<ReceivedEmail> {
  const m = await api<GmailMessage>(`/messages/${id}?format=full`);
  return {
    id: m.id,
    threadId: m.threadId,
    from: header(m, "from") ?? "",
    subject: header(m, "subject") ?? "",
    text: findPart(m.payload, "text/plain"),
    html: findPart(m.payload, "text/html"),
    message_id: header(m, "message-id"),
    in_reply_to: header(m, "in-reply-to"),
    references: header(m, "references"),
  };
}

export async function gmailMarkRead(id: string): Promise<void> {
  await api(`/messages/${id}/modify`, { method: "POST", body: JSON.stringify({ removeLabelIds: ["UNREAD"] }) });
}
