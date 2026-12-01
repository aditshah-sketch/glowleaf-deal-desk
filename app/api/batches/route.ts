import { getDb } from "@/lib/db";
import { json, safe } from "@/lib/http";

export const GET = safe(async () => {
  const db = await getDb();
  const rows = await db.query(
    `select b.id, b.created_at, b.mode, b.status, b.deadline_at, b.summary_sent_at, b.source_filename, b.target_slots,
       count(i.uid)::int as invites,
       count(*) filter (where i.state in ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED'))::int as closed,
       count(*) filter (where i.state = 'CONFIRMED')::int as confirmed,
       min(i.campaign) as campaign
     from batches b left join invites i on i.batch_id=b.id
     group by b.id order by b.created_at desc limit 50`,
  );
  return json({ ok: true, batches: rows });
});
