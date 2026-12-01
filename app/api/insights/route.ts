import { getDb } from "@/lib/db";
import { json, safe } from "@/lib/http";

// Creator scorecard across all batches (dashboard only).
export const GET = safe(async () => {
  const db = await getDb();
  const rows = await db.query(
    `select h.email, max(i.creator_name) as name, max(i.niche) as niche,
       coalesce(h.invites_total,0)::int as invites, coalesce(h.replies_total,0)::int as replies,
       case when h.replies_total > 0 then (h.reply_seconds_total / h.replies_total)::float8 else null end as avg_reply_seconds,
       coalesce(h.confirmed_total,0)::int as confirmed, coalesce(h.declined_total,0)::int as declined,
       coalesce(h.escalated_total,0)::int as escalated,
       case when h.ask_count > 0 then (h.ask_ratio_sum / h.ask_count)::float8 else null end as avg_ask_ratio,
       coalesce(h.ask_count,0)::int as asks,
       count(distinct i.batch_id)::int as campaigns
     from creator_history h left join invites i on i.creator_email = h.email
     group by h.email, h.invites_total, h.replies_total, h.reply_seconds_total, h.confirmed_total, h.declined_total, h.escalated_total, h.ask_ratio_sum, h.ask_count
     order by h.invites_total desc limit 100`,
  );
  const unmatched = await db.query(`select id, at, subject, reason from unmatched_inbound order by at desc limit 20`);
  return json({ ok: true, creators: rows, unmatched });
});
