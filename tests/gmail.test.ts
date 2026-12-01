import { describe, expect, it } from "vitest";
import { buildMime, encodeHeader } from "@/lib/gmail";

describe("Gmail MIME", () => {
  it("encodes non-ASCII subjects (× and ₹) per RFC 2047", () => {
    expect(encodeHeader("[INV-001] Glowleaf × Glow")).toMatch(/^=\?UTF-8\?B\?/);
    expect(encodeHeader("ESCALATION [INV-004]")).toBe("ESCALATION [INV-004]");
  });
  it("builds a threaded multipart message", () => {
    const raw = buildMime({ from: "G <g@x.com>", to: ["a@b.com"], subject: "Creator outreach summary", text: "INV-001 | CONFIRMED | 12000", html: "<p>x</p>", messageId: "<1@x.com>", inReplyTo: "<0@x.com>", references: ["<0@x.com>"] });
    expect(raw).toContain("Subject: Creator outreach summary");
    expect(raw).toContain("In-Reply-To: <0@x.com>");
    expect(raw).toContain("multipart/alternative");
    const textPart = raw.split("Content-Transfer-Encoding: base64\r\n\r\n")[1].split("\r\n--")[0].replace(/\r\n/g, "");
    expect(Buffer.from(textPart, "base64").toString()).toBe("INV-001 | CONFIRMED | 12000");
  });
});
