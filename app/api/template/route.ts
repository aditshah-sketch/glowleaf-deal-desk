import fs from "node:fs/promises";
import path from "node:path";
import { safe } from "@/lib/http";

export const GET = safe(async () => {
  const buf = await fs.readFile(path.join(process.cwd(), "public", "Glowleaf_Input_Template.xlsx"));
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Glowleaf_Input_Template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
});
