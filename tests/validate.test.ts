import { beforeEach, describe, expect, it } from "vitest";
import { C_HEAD, I_HEAD, RIYA, allOutbound, freshDb, inviteRow, roster, upload, validate, workbook } from "./helpers";
import { POST as uploadPOST } from "@/app/api/upload/route";

const ARJ = ["C002", "Arjun Mehta", "arjun@example.com", "Grooming", 8000, 11000];

beforeEach(freshDb);

async function expect422(bytes: Uint8Array, code: string) {
  const r = await upload(bytes);
  expect(r.status).toBe(422);
  expect(r.body.ok).toBe(false);
  expect(r.body.errors.map((e: any) => e.code)).toContain(code);
  const sent = await allOutbound();
  expect(sent.filter((m: any) => m.kind !== "ERROR")).toHaveLength(0); // zero creator emails
  return r.body.errors;
}

describe("G23: every validation code returns 422 with nothing sent to creators", () => {
  it("MISSING_SHEET", async () => {
    await expect422(workbook({ Creators: [C_HEAD, RIYA] }), "MISSING_SHEET");
  });
  it("MISSING_SHEET is case-insensitive and trimmed", async () => {
    const r = await upload(workbook({ " creators ": [C_HEAD, RIYA], INVITATIONS: [I_HEAD, inviteRow("INV-001", "C001")] }));
    expect(r.status).toBe(200);
  });
  it("MISSING_COLUMN", async () => {
    await expect422(workbook({ Creators: [C_HEAD.slice(0, 5), RIYA.slice(0, 5)], Invitations: [I_HEAD, inviteRow("INV-001", "C001")] }), "MISSING_COLUMN");
  });
  it("EMPTY_SHEET", async () => {
    await expect422(workbook({ Creators: [C_HEAD, RIYA], Invitations: [I_HEAD] }), "EMPTY_SHEET");
  });
  it("UNKNOWN_CREATOR", async () => {
    await expect422(roster([RIYA], [inviteRow("INV-001", "C001"), inviteRow("INV-002", "C999")]), "UNKNOWN_CREATOR");
  });
  it("CREATOR_NO_EMAIL", async () => {
    await expect422(roster([["C001", "Riya", "", "Skincare", 10000, 14000]], [inviteRow("INV-001", "C001")]), "CREATOR_NO_EMAIL");
  });
  it("INVALID_EMAIL", async () => {
    await expect422(roster([["C001", "Riya", "riya-at-example", "Skincare", 10000, 14000]], [inviteRow("INV-001", "C001")]), "INVALID_EMAIL");
  });
  it("NO_MANAGER_EMAIL", async () => {
    await expect422(roster([RIYA], [inviteRow("INV-001", "C001", "")]), "NO_MANAGER_EMAIL");
  });
  it("INVALID_MANAGER_EMAIL", async () => {
    await expect422(roster([RIYA], [inviteRow("INV-001", "C001", "manager at glowleaf")]), "INVALID_MANAGER_EMAIL");
  });
  it("DUPLICATE_INVITE_ID", async () => {
    await expect422(roster([RIYA, ARJ], [inviteRow("INV-001", "C001"), inviteRow("INV-001", "C002")]), "DUPLICATE_INVITE_ID");
  });
  it("DUPLICATE_CREATOR_ID", async () => {
    await expect422(roster([RIYA, ["C001", "Riya K", "r2@example.com", "Skincare", 1, 2]], [inviteRow("INV-001", "C001")]), "DUPLICATE_CREATOR_ID");
  });
  it("INVALID_FEE", async () => {
    await expect422(roster([["C001", "Riya", "riya@example.com", "Skincare", "abc", 14000]], [inviteRow("INV-001", "C001")]), "INVALID_FEE");
    await freshDb();
    await expect422(roster([["C001", "Riya", "riya@example.com", "Skincare", 0, 14000]], [inviteRow("INV-001", "C001")]), "INVALID_FEE");
  });
  it("accepts ₹ and commas in fees", async () => {
    const r = await upload(roster([["C001", "Riya", "riya@example.com", "Skincare", "₹10,000", "₹14,000"]], [inviteRow("INV-001", "C001")]));
    expect(r.status).toBe(200);
  });
  it("MAX_BELOW_STANDARD", async () => {
    await expect422(roster([["C001", "Riya", "riya@example.com", "Skincare", 14000, 10000]], [inviteRow("INV-001", "C001")]), "MAX_BELOW_STANDARD");
  });
  it("MISSING_REQUIRED_FIELD", async () => {
    await expect422(roster([RIYA], [["INV-001", "C001", "", "1 Reel", "2026-12-15", "m@example.com"]]), "MISSING_REQUIRED_FIELD");
  });
  it("BAD_FILE (named xlsx, not a workbook)", async () => {
    const r = await upload(new TextEncoder().encode("not a spreadsheet at all"), {}, "roster.xlsx");
    expect(r.status).toBe(422);
    expect(r.body.errors[0].code).toBe("BAD_FILE");
  });
  it("415 for a non-Excel file", async () => {
    const r = await upload(new TextEncoder().encode("a,b\n1,2"), {}, "roster.csv");
    expect(r.status).toBe(415);
  });
  it("413 for a file over 2 MB", async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 10);
    big[0] = 0x50; big[1] = 0x4b; big[2] = 0x03; big[3] = 0x04;
    const r = await upload(big);
    expect(r.status).toBe(413);
  });
  it("400 when no file is sent", async () => {
    const res = await uploadPOST(new Request("http://localhost/api/upload", { method: "POST" }));
    expect(res.status).toBe(400);
    expect((await res.json()).ok).toBe(false);
  });
  it("reports all errors at once with Excel row numbers", async () => {
    const errors = await expect422(
      roster([["C001", "Riya", "", "Skincare", 10000, 14000], ["C002", "Arjun", "arjun@example.com", "x", 9000, 8000]], [inviteRow("INV-001", "C001", ""), inviteRow("INV-002", "C404")]),
      "CREATOR_NO_EMAIL",
    );
    const codes = errors.map((e: any) => e.code);
    expect(codes).toEqual(expect.arrayContaining(["CREATOR_NO_EMAIL", "MAX_BELOW_STANDARD", "NO_MANAGER_EMAIL", "UNKNOWN_CREATOR"]));
    expect(errors.find((e: any) => e.code === "CREATOR_NO_EMAIL").row).toBe(2);
    expect(errors.find((e: any) => e.code === "UNKNOWN_CREATOR").row).toBe(3);
  });
  it("sends the manager a file-problem email (not to creators)", async () => {
    await upload(roster([RIYA], [inviteRow("INV-001", "C999")]));
    const sent = await allOutbound();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Glowleaf upload problem: nothing was sent");
    expect(sent[0].to_email).toBe("manager@example.com");
  });
  it("parsing tolerance: header case/spaces, blank rows, extra columns, date serials", async () => {
    const wb = workbook({
      Creators: [["Creator ID", " Name ", "EMAIL", "Niche", "Standard Fee", "Max Fee", "Notes"], ["C001", "Riya", "  RIYA@Example.com ", "Skin", 10000, 14000, "x"], [], ["C002", "Arjun", "arjun@example.com", "Groom", 8000, 11000, ""]],
      Invitations: [["Invite ID", "Creator ID", "Campaign", "Deliverables", "Post Deadline", "Manager Email"], ["INV-001", "C001", "Glow", "1 Reel", 46371, "m@example.com"]],
    });
    const r = await validate(wb);
    expect(r.status).toBe(200);
    expect(r.body.summary).toMatchObject({ creators: 2, invites: 1 });
  });
  it("validate is a dry run", async () => {
    const r = await validate(roster([RIYA], [inviteRow("INV-001", "C001")]));
    expect(r.body).toMatchObject({ ok: true, summary: { creators: 1, invites: 1 } });
    expect(await allOutbound()).toHaveLength(0);
  });
  it("accepts a JSON roster too", async () => {
    const res = await uploadPOST(
      new Request("http://localhost/api/upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          creators: [{ creator_id: "C001", name: "Riya", email: "riya@example.com", niche: "Skin", standard_fee: 10000, max_fee: 14000 }],
          invitations: [{ invite_id: "INV-001", creator_id: "C001", campaign: "Glow", deliverables: "1 Reel", post_deadline: "2026-12-15", manager_email: "m@example.com" }],
        }),
      }),
    );
    expect(res.status).toBe(200);
  });
  it("accepts the raw xlsx body", async () => {
    const res = await uploadPOST(new Request("http://localhost/api/upload", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: roster([RIYA], [inviteRow("INV-001", "C001")]) as BodyInit }));
    expect(res.status).toBe(200);
  });
});
