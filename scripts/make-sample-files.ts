// Writes sample rosters to samples/: one valid demo file and one bad file per validation code.
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";

type Rows = (string | number | null)[][];
const C_HEAD = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const I_HEAD = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const out = path.join(process.cwd(), "samples");
fs.mkdirSync(out, { recursive: true });

function write(name: string, sheets: Record<string, Rows>) {
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
  XLSX.writeFile(wb, path.join(out, name));
}

const creators: Rows = [
  C_HEAD,
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Arjun Mehta", "arjun.mehta@example.com", "Men's grooming", 8000, 11000],
  ["C003", "Sana Sheikh", "sana.sheikh@example.com", "Clean beauty", 12000, 16000],
  ["C004", "Kavya Iyer", "kavya.iyer@example.com", "Skincare", 9000, 12500],
  ["C005", "Neha Desai", "neha.desai@example.com", "Lifestyle", 15000, 20000],
  ["C006", "Rohan Gupta", "rohan.gupta@example.com", "Fitness", 7000, 9500],
  ["C007", "Ishita Rao", "ishita.rao@example.com", "Makeup", 11000, 15000],
  ["C008", "Dev Malhotra", "dev.malhotra@example.com", "Skincare", 10000, 14000],
];
const invites: Rows = [I_HEAD];
creators.slice(1).forEach((c, i) => invites.push([`INV-00${i + 1}`, c[0], "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]));

write("valid_demo.xlsx", { Creators: creators, Invitations: invites });
write("valid_single.xlsx", { Creators: creators.slice(0, 2), Invitations: invites.slice(0, 2) });

const one = (c: Rows, i: Rows) => ({ Creators: c, Invitations: i });
const c1 = creators.slice(0, 3);
const i1 = invites.slice(0, 3);
write("bad_MISSING_SHEET.xlsx", { Creators: c1 });
write("bad_MISSING_COLUMN.xlsx", one([C_HEAD.filter((h) => h !== "max_fee"), ...c1.slice(1).map((r) => r.slice(0, 5))], i1));
write("bad_EMPTY_SHEET.xlsx", one(c1, [I_HEAD]));
write("bad_UNKNOWN_CREATOR.xlsx", one(c1, [...i1, ["INV-009", "C999", "Glow Serum Launch", "1 Reel", "2026-12-15", "manager@example.com"]]));
write("bad_CREATOR_NO_EMAIL.xlsx", one([C_HEAD, ["C001", "Riya Kapoor", "", "Skincare", 10000, 14000], c1[2]], i1));
write("bad_INVALID_EMAIL.xlsx", one([C_HEAD, ["C001", "Riya Kapoor", "riya.kapoor-at-example", "Skincare", 10000, 14000], c1[2]], i1));
write("bad_NO_MANAGER_EMAIL.xlsx", one(c1, [I_HEAD, ["INV-001", "C001", "Glow Serum Launch", "1 Reel", "2026-12-15", ""], i1[2]]));
write("bad_INVALID_MANAGER_EMAIL.xlsx", one(c1, [I_HEAD, ["INV-001", "C001", "Glow Serum Launch", "1 Reel", "2026-12-15", "manager at glowleaf"], i1[2]]));
write("bad_DUPLICATE_INVITE_ID.xlsx", one(c1, [I_HEAD, i1[1], ["INV-001", "C002", "Glow Serum Launch", "1 Reel", "2026-12-15", "manager@example.com"]]));
write("bad_DUPLICATE_CREATOR_ID.xlsx", one([C_HEAD, c1[1], ["C001", "Riya K", "riya2@example.com", "Skincare", 10000, 14000]], [I_HEAD, i1[1]]));
write("bad_INVALID_FEE.xlsx", one([C_HEAD, ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", "ten thousand", 14000], c1[2]], i1));
write("bad_MAX_BELOW_STANDARD.xlsx", one([C_HEAD, ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 14000, 10000], c1[2]], i1));
write("bad_MISSING_REQUIRED_FIELD.xlsx", one(c1, [I_HEAD, ["INV-001", "C001", "", "1 Reel", "2026-12-15", "manager@example.com"], i1[2]]));
fs.writeFileSync(path.join(out, "bad_BAD_FILE.xlsx"), "this is not a spreadsheet");
fs.writeFileSync(path.join(out, "bad_UNSUPPORTED_TYPE.csv"), "creator_id,name\nC001,Riya\n");
console.log("samples written to", out);
