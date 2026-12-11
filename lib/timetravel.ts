// Time travel ("move the clock forward") is a demo and test tool. It must never
// rush a campaign that emails real people: reminders and the summary would go out early.
import { getDb } from "./db";
import { isReservedDomain } from "./mail";

/** True when every creator, manager and uploader address in the batch is a test address (example.com, .test, …). */
export async function isTestOnlyBatch(batchId: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db.query<{ email: string | null }>(
    `select creator_email as email from invites where batch_id::text=$1
     union select manager_email from invites where batch_id::text=$1
     union select uploader_email from batches where id::text=$1`,
    [batchId],
  );
  const emails = rows.map((r) => (r.email ?? "").trim()).filter(Boolean);
  if (emails.length === 0) return false;
  return emails.every((e) => isReservedDomain(e));
}

/** Running batches whose recipients are all test addresses. */
export async function testOnlyRunningBatches(): Promise<string[]> {
  const db = await getDb();
  const ids = await db.query<{ id: string }>(`select id::text as id from batches where status='RUNNING'`);
  const out: string[] = [];
  for (const { id } of ids) if (await isTestOnlyBatch(id)) out.push(id);
  return out;
}
