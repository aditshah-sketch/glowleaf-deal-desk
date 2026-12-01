import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { SCHEMA_SQL } from "@/lib/schema";

it("lib/schema.ts matches db/schema.sql", () => {
  expect(SCHEMA_SQL).toBe(fs.readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8"));
});
