// One small database interface used everywhere. Production uses node-postgres
// (Neon pooled URL). Tests and local dev without DATABASE_URL use PGlite, an
// in-process Postgres, so the same SQL runs in both.
import { config } from "./config";
import { SCHEMA_SQL } from "./schema";

export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (q: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}

let current: Db | null = null;
let schemaReady: Promise<void> | null = null;

export function schemaSql(): string {
  return SCHEMA_SQL;
}

async function makePg(url: string): Promise<Db> {
  const pg = await import("pg");
  const Pool = pg.default?.Pool ?? (pg as unknown as { Pool: typeof import("pg").Pool }).Pool;
  // Return numeric as JS numbers (fees are well within double precision).
  const types = pg.default?.types ?? (pg as unknown as { types: typeof import("pg").types }).types;
  types.setTypeParser(1700, (v: string) => (v === null ? null : Number(v)));
  types.setTypeParser(20, (v: string) => (v === null ? null : Number(v)));
  const pool = new Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false },
  });
  const wrap = (runner: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Db => ({
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await runner.query(sql, params);
      return r.rows as T[];
    },
    async exec(sql: string) {
      await runner.query(sql);
    },
    async tx() {
      throw new Error("nested tx not supported");
    },
  });
  return {
    ...wrap(pool),
    async tx<T>(fn: (q: Db) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn(wrap(client));
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

type PGliteLike = {
  query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }>;
  exec: (s: string) => Promise<unknown>;
  transaction: <T>(fn: (tx: { query: PGliteLike["query"]; exec: PGliteLike["exec"] }) => Promise<T>) => Promise<T>;
};

export function wrapPglite(pg: PGliteLike): Db {
  // PGlite is single-connection; serialise transactions through a promise chain.
  let chain: Promise<unknown> = Promise.resolve();
  const num = (rows: unknown[]) =>
    rows.map((r) => {
      const o = r as Row;
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (typeof v === "string" && NUMERIC_COLS.has(k) && v !== "") o[k] = Number(v);
        if (typeof v === "bigint") o[k] = Number(v);
      }
      return o;
    });
  const inner = (runner: { query: PGliteLike["query"]; exec: PGliteLike["exec"] }): Db => ({
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await runner.query(sql, params);
      return num(r.rows) as T[];
    },
    async exec(sql: string) {
      await runner.exec(sql);
    },
    async tx() {
      throw new Error("nested tx not supported");
    },
  });
  const run = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = chain.then(fn, fn);
    chain = p.catch(() => undefined);
    return p;
  };
  return {
    query: (sql, params) => run(() => inner(pg).query(sql, params)),
    exec: (sql) => run(() => inner(pg).exec(sql)),
    tx: (fn) => run(() => pg.transaction((t) => fn(inner(t)))),
  };
}

const NUMERIC_COLS = new Set([
  "standard_fee",
  "max_fee",
  "current_offer",
  "final_fee",
  "highest_ask",
  "ask_ratio_sum",
  "reply_seconds_total",
  "id_num",
  "count",
  "n",
]);

async function makePglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  return wrapPglite(pg as unknown as PGliteLike);
}

/** Use a specific Db (tests). Resets schema readiness. */
export function setDb(db: Db | null) {
  current = db;
  schemaReady = null;
}

export async function getDb(): Promise<Db> {
  if (!current) {
    const url = config.databaseUrl;
    const db = url ? await makePg(url) : await makePglite();
    if (!current) current = db;
  }
  if (!schemaReady) {
    const db = current;
    schemaReady = (async () => {
      try {
        await db.exec(schemaSql());
      } catch {
        // Two cold starts can race on CREATE ... IF NOT EXISTS; retry once.
        await new Promise((r) => setTimeout(r, 250));
        await db.exec(schemaSql());
      }
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  await schemaReady;
  return current;
}

export function usingLocalDb(): boolean {
  return !config.databaseUrl;
}
