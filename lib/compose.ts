// Writes every email. Creator emails: Gemini drafts the words around a fee the
// code passes in, the guard checks it, and a hand-written template is the fallback.
import { z } from "zod";
import { generateJson } from "./ai";
import { guardCreatorEmail } from "./guard";
import { inr } from "./rules";

export type CreatorKind = "INVITE" | "COUNTER" | "CLARIFY" | "REMINDER" | "CONFIRM" | "DECLINE_POLITE" | "HOLDING";

export interface ComposeCtx {
  kind: CreatorKind;
  inviteId: string;
  creatorName: string;
  niche: string;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  fee: number | null; // the only amount the email may mention
}

export const SIGN_OFF = "Warm regards,\nThe Glowleaf partnerships team";

export function firstName(name: string): string {
  const n = (name || "").trim().split(/\s+/)[0];
  return n || "there";
}

export function subjectFor(kind: CreatorKind, inviteId: string, campaign: string): string {
  if (kind === "INVITE") return `[${inviteId}] Glowleaf × ${campaign}: collaboration invite`;
  return `[${inviteId}] Re: Glowleaf × ${campaign}`;
}

export function templateBody(c: ComposeCtx): string {
  const hi = `Hi ${firstName(c.creatorName)},`;
  const fee = c.fee !== null ? inr(c.fee) : "";
  const niche = c.niche ? `${c.niche.toLowerCase()} ` : "";
  switch (c.kind) {
    case "INVITE":
      return [
        hi,
        `We love your ${niche}content and would like you to be part of Glowleaf's ${c.campaign} campaign.`,
        `What we would need: ${c.deliverables}, posted by ${c.postDeadline}.\nFee: ${fee} for the deliverables above.`,
        `Posts would carry a paid partnership label, as per ASCI guidelines.`,
        `Reply YES to confirm, or tell us what works for you.`,
        SIGN_OFF,
      ].join("\n\n");
    case "COUNTER":
      return [
        hi,
        `Thank you for getting back to us. We can do ${fee} for the same deliverables (${c.deliverables}, posted by ${c.postDeadline}).`,
        `If that works, just reply YES and we will lock it in.`,
        SIGN_OFF,
      ].join("\n\n");
    case "CLARIFY":
      return [
        hi,
        `Thanks for your reply. Just to be sure we understood you: our offer for the ${c.campaign} campaign is ${fee} for ${c.deliverables}, posted by ${c.postDeadline}.`,
        `Could you reply YES to confirm, or tell us the fee that would work for you?`,
        SIGN_OFF,
      ].join("\n\n");
    case "REMINDER":
      return [
        hi,
        `A gentle nudge on our invite for Glowleaf's ${c.campaign} campaign: ${c.deliverables}, posted by ${c.postDeadline}, for ${fee}.`,
        `Reply YES to confirm, or tell us what works for you. We would love to have you on board.`,
        SIGN_OFF,
      ].join("\n\n");
    case "CONFIRM":
      return [
        hi,
        `Wonderful, you're confirmed for Glowleaf's ${c.campaign} campaign.`,
        `Fee: ${fee}\nDeliverables: ${c.deliverables}\nPosting deadline: ${c.postDeadline}`,
        `Our team will follow up shortly with next steps. Thank you!`,
        SIGN_OFF,
      ].join("\n\n");
    case "DECLINE_POLITE":
      return [
        hi,
        `Thank you for taking the time to reply. We won't be able to go ahead together on the ${c.campaign} campaign this time.`,
        `We really enjoy your work and hope to collaborate on a future campaign.`,
        SIGN_OFF,
      ].join("\n\n");
    case "HOLDING":
      return [
        hi,
        `Thanks for your note. We are checking the details with the team and will come back to you shortly.`,
        SIGN_OFF,
      ].join("\n\n");
  }
}

const COMPOSER_SYSTEM = `You write short, warm, professional emails from the partnerships team at Glowleaf, an Indian D2C skincare brand, to a micro-creator. 60 to 110 words. Address the creator by first name. Use only the facts and the fee provided, written exactly as given (for example ₹12,000). Do not mention budgets, maximums, approvals or internal limits. Do not promise anything not provided (no exclusivity, usage or ad rights, product shipping details, or extra payments). Do not mention any other amount of money. Never say you agree with, accept or understand their fee or terms; just state what we can offer. One clear call to action. Separate paragraphs with a blank line (\n\n). End with "Warm regards," on its own line, then "The Glowleaf partnerships team" on the next line. Return only JSON { "body": "..." }.`;

const PURPOSE: Record<CreatorKind, string> = {
  INVITE: "Invite the creator to the campaign. Say why them (their niche). State campaign, deliverables, posting deadline and the fee. Ask them to reply YES to confirm, or tell us what works for them. Include one line that posts carry a paid partnership label.",
  COUNTER: "The creator asked for a different fee. Say we can do the fee given for the same deliverables. Warm and brief. Ask them to reply YES to lock it in.",
  CLARIFY: "The creator's last reply was unclear. Restate the full offer (fee, deliverables, deadline) and ask them to reply YES or tell us the fee that works.",
  REMINDER: "A gentle reminder about the invite, restating the fee, deliverables and deadline. Ask them to reply YES or tell us what works.",
  CONFIRM: "Confirm the deal. Restate fee, deliverables and posting deadline. Say the team will follow up with next steps.",
  DECLINE_POLITE: "Politely say we cannot go ahead this time. Do not mention any fee. Leave the door open for future campaigns.",
  HOLDING: "A neutral holding note: thank them, say we are checking the details with the team and will come back. Do not agree to or refuse anything. Do not mention any fee.",
};

const BodySchema = z.object({ body: z.string().min(20).max(2000) });

export interface Composed {
  subject: string;
  body: string;
  source: "ai" | "template";
  guard: string[];
}

export async function composeCreatorEmail(c: ComposeCtx, maxFee: number, opts: { useAi?: boolean } = {}): Promise<Composed> {
  const subject = subjectFor(c.kind, c.inviteId, c.campaign);
  const facts = {
    creator_first_name: firstName(c.creatorName),
    niche: c.niche,
    campaign: c.campaign,
    deliverables: c.deliverables,
    posting_deadline: c.postDeadline,
    fee: c.fee !== null ? inr(c.fee) : null,
  };
  const guardViolations: string[] = [];
  if (opts.useAi !== false) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await generateJson({
        task: "compose",
        system: COMPOSER_SYSTEM,
        user: `Purpose: ${PURPOSE[c.kind]}\nFacts (JSON): ${JSON.stringify(facts)}`,
        schema: { type: "object", properties: { body: { type: "string" } }, required: ["body"] },
        temperature: 0.4,
        timeoutMs: 9_000,
        retries: 0,
      });
      if (!out) break; // model down: go straight to the template
      const parsed = BodySchema.safeParse(out);
      if (!parsed.success) {
        guardViolations.push("G_BAD_JSON");
        continue;
      }
      const body = parsed.data.body.trim();
      const g = guardCreatorEmail({ inviteId: c.inviteId, subject, body, offerFee: c.fee, maxFee });
      if (g.ok) return { subject, body, source: "ai", guard: guardViolations };
      guardViolations.push(...g.violations);
    }
  }
  return { subject, body: templateBody(c), source: "template", guard: [...new Set(guardViolations)] };
}

export function toHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1f2a24">${esc
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("")}</div>`;
}

// ---------- Manager emails (deterministic) ----------

export interface EscalationCtx {
  inviteId: string;
  creatorName: string;
  creatorId: string;
  niche: string;
  campaign: string;
  deliverables: string;
  postDeadline: string;
  topics: string[];
  quote: string;
  standardFee: number;
  feeOnTable: number | null;
  askedFee: number | null;
}

const TOPIC_WORDS: Record<string, string> = {
  EXCLUSIVITY: "exclusivity",
  USAGE_RIGHTS_ADS: "reuse of their content in ads / usage rights",
  EXTRA_DELIVERABLES: "extra deliverables",
  TIMELINE_CHANGE: "a change to the timeline",
  PAYMENT_TERMS: "payment terms (advance / upfront)",
  BARTER_OR_PRODUCT_ONLY: "barter or product-only terms",
  LEGAL_OR_CONTRACT: "a contract or legal terms",
  OTHER_NOT_IN_BRIEF: "something the brief does not cover",
  FEE_GUARD: "a fee the system could not safely confirm",
};

export function escalationSubject(inviteId: string): string {
  return `ESCALATION [${inviteId}]`;
}

export function escalationBody(e: EscalationCtx): string {
  const topics = e.topics.map((t) => TOPIC_WORDS[t] ?? t).join("; ");
  return [
    `Invite ${e.inviteId} needs your decision.`,
    `Creator: ${e.creatorName} (${e.creatorId}), ${e.niche || "niche not given"}\nCampaign: ${e.campaign}\nDeliverables: ${e.deliverables}, posting by ${e.postDeadline}`,
    `What they asked for: ${topics}`,
    `Their words:\n"${e.quote}"`,
    `What the brief covers: a fee for the deliverables above. It does not cover ${topics}, so nothing has been agreed or refused.`,
    `Fee on file: ${inr(e.standardFee)}\nFee on the table: ${e.feeOnTable !== null ? inr(e.feeOnTable) : "-"}${e.askedFee ? `\nFee they asked for: ${inr(e.askedFee)}` : ""}`,
    `Your options:\n1. Approve the request and reply to the creator directly.\n2. Decline the request and offer the deal on the original terms.\n3. Counter with your own terms.`,
    `The creator has not been told yes or no. This invite will show as ESCALATED in the summary.`,
    `Glowleaf Deal Desk`,
  ].join("\n\n");
}

export const SUMMARY_SUBJECT = "Creator outreach summary";
export const FILE_PROBLEM_SUBJECT = "Glowleaf upload problem: nothing was sent";

export function fileProblemBody(filename: string | null, problems: string): string {
  return [
    `Hello,`,
    `The roster${filename ? ` "${filename}"` : ""} could not be used, so nothing was sent to any creator.`,
    `Please fix the following and upload the file again:`,
    problems,
    `Glowleaf Deal Desk`,
  ].join("\n\n");
}
