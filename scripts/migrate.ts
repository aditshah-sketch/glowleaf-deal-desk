// Applies db/schema.sql (idempotent) to DATABASE_URL.
import { getDb, schemaSql } from "../lib/db";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first");
  const db = await getDb();
  await db.exec(schemaSql());
  const t = await db.query<{ table_name: string }>(`select table_name from information_schema.tables where table_schema='public' order by 1`);
  console.log("migrated:", t.map((r) => r.table_name).join(", "));
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("migrate failed:", (e as Error).message);
    process.exit(1);
  });
