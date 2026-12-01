// Replays the official example. Until the official test example arrives, this uses the
// template supplied with the brief (public/Glowleaf_Input_Template.xlsx: C001 Riya Kapoor,
// standard 10000, max 14000, invite INV-001) and the brief's summary format.
import fs from "node:fs";
import path from "node:path";
import { beforeEach, expect, it } from "vitest";
import { freshDb, outbox, reply, summary, tickFF, upload } from "./helpers";

beforeEach(freshDb);

const template = () => new Uint8Array(fs.readFileSync(path.join(process.cwd(), "public", "Glowleaf_Input_Template.xlsx")));

it("official template: upload → invite → reply → one summary in the exact format", async () => {
  const up = await upload(template(), {}, "Glowleaf_Input_Template.xlsx");
  expect(up.status).toBe(200);
  expect(up.body).toMatchObject({ ok: true, invites: [{ invite_id: "INV-001", state: "INVITED" }] });
  const b = up.body.batch_id;

  const sent = await outbox(b);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ to: "riya.kapoor@example.com", subject: "[INV-001] Glowleaf × Glow Serum Launch: collaboration invite", delivery: "SIMULATED" });

  const r = await reply({ from: "riya.kapoor@example.com", subject: "Re: [INV-001] Glowleaf × Glow Serum Launch", text: "Can we do 12,000?" });
  expect(r.body).toMatchObject({ matched_invite: "INV-001", state_after: "CONFIRMED", fee: 12000 });

  const s = await summary(b);
  expect(s.status).toBe(200);
  expect(s.text).toBe("INV-001 | CONFIRMED | 12000");
  const mails = await outbox(b);
  const sum = mails.filter((m) => m.subject === "Creator outreach summary");
  expect(sum).toHaveLength(1);
  expect(sum[0].to).toBe("manager@example.com");
  expect(sum[0].body_text).toBe("INV-001 | CONFIRMED | 12000");
});

it("official template: silence all the way → NO_RESPONSE summary", async () => {
  const b = (await upload(template())).body.batch_id;
  await tickFF(50 * 60, b);
  await tickFF(100 * 60, b);
  expect((await summary(b)).text).toBe("INV-001 | NO_RESPONSE | -");
});
