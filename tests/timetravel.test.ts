import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { POST as tickPOST } from "@/app/api/tick/route";
import { RIYA, freshDb, inviteRow, roster, tickFF, upload } from "./helpers";

beforeEach(freshDb);

const REAL = ["C002", "Real Person", "real.person@gmail.com", "Skincare", 30000, 30000];

async function states(batchId: string) {
  const db = await getDb();
  return (await db.query<any>(`select state, reminder_count from invites where batch_id=$1`, [batchId]))[0];
}

describe("time travel never rushes real campaigns", () => {
  it("refuses to fast-forward a campaign with a real creator address", async () => {
    const b = (await upload(roster([REAL], [inviteRow("INV-001", "C002")]))).body.batch_id;
    const r = await tickFF(125 * 60, b);
    expect(r.status).toBe(403);
    expect(r.body.errors[0].code).toBe("TIME_TRAVEL_REAL_RECIPIENTS");
    expect(await states(b)).toMatchObject({ state: "INVITED", reminder_count: 0 });
  });

  it("refuses when only the manager address is real (the summary would go out early)", async () => {
    const b = (await upload(roster([RIYA], [inviteRow("INV-001", "C001", "boss@glowleaf.in")]))).body.batch_id;
    expect((await tickFF(125 * 60, b)).status).toBe(403);
  });

  it("still fast-forwards test-only campaigns", async () => {
    const b = (await upload(roster([RIYA], [inviteRow("INV-001", "C001")]))).body.batch_id;
    const r = await tickFF(50 * 60, b);
    expect(r.status).toBe(200);
    expect(r.body.reminders).toBe(1);
  });

  it("a fast-forward without batch_id moves only test-only campaigns", async () => {
    const test = (await upload(roster([RIYA], [inviteRow("INV-001", "C001")]))).body.batch_id;
    const real = (await upload(roster([REAL], [inviteRow("INV-001", "C002")]))).body.batch_id;
    const r = await tickFF(125 * 60);
    expect(r.status).toBe(200);
    expect(r.body.batches_moved).toBe(1);
    expect((await states(test)).state).toBe("NO_RESPONSE");
    expect(await states(real)).toMatchObject({ state: "INVITED", reminder_count: 0 });
  });

  it("the cron secret can still fast-forward anything (scripted tests)", async () => {
    process.env.CRON_SECRET = "s3cret-test";
    try {
      const b = (await upload(roster([REAL], [inviteRow("INV-001", "C002")]))).body.batch_id;
      const res = await tickPOST(
        new Request("http://localhost/api/tick", { method: "POST", headers: { "content-type": "application/json", "x-cron-secret": "s3cret-test" }, body: JSON.stringify({ fast_forward_seconds: 7500, batch_id: b }) }),
      );
      expect(res.status).toBe(200);
      expect((await states(b)).state).toBe("NO_RESPONSE");
    } finally {
      delete process.env.CRON_SECRET;
    }
  });
});
