// Reads the roster workbook (or a JSON roster) into plain rows with Excel row numbers.
import * as XLSX from "xlsx";

export type Cell = string | number | boolean | null;
export interface RawRow {
  row: number; // Excel row number (1-based, header is usually row 1)
  data: Record<string, Cell>;
}
export interface RawSheet {
  name: string;
  headers: string[];
  rows: RawRow[];
}
export interface RawRoster {
  creators?: RawSheet;
  invitations?: RawSheet;
  sheetNames: string[];
}

export class BadFileError extends Error {
  code = "BAD_FILE" as const;
}

export function normHeader(h: unknown): string {
  return String(h ?? "")
    .replace(/ /g, " ")
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

// Friendly aliases so a slightly different header still maps to the brief's column.
const ALIASES: Record<string, string> = {
  creator: "creator_id",
  creatorid: "creator_id",
  invite: "invite_id",
  inviteid: "invite_id",
  invitation_id: "invite_id",
  creator_name: "name",
  email_address: "email",
  creator_email: "email",
  standard: "standard_fee",
  standardfee: "standard_fee",
  fee: "standard_fee",
  max: "max_fee",
  maxfee: "max_fee",
  maximum_fee: "max_fee",
  max_approved_fee: "max_fee",
  manager: "manager_email",
  manageremail: "manager_email",
  brand_manager_email: "manager_email",
  deadline: "post_deadline",
  posting_deadline: "post_deadline",
  postdeadline: "post_deadline",
  campaign_name: "campaign",
  product: "campaign",
  deliverable: "deliverables",
};

function canonical(h: string): string {
  return ALIASES[h] ?? h;
}

export function isZip(buf: Uint8Array): boolean {
  return buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}
export function isOle(buf: Uint8Array): boolean {
  return buf.length > 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
}

function excelSerialToIso(n: number): string {
  const d = XLSX.SSF.parse_date_code(n);
  if (!d || !d.y) return String(n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.y}-${p(d.m)}-${p(d.d)}`;
}

function sheetToRaw(ws: XLSX.WorkSheet, name: string): RawSheet {
  const ref = ws["!ref"];
  if (!ref) return { name, headers: [], rows: [] };
  const range = XLSX.utils.decode_range(ref);
  const matrix = XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, blankrows: true, defval: null, raw: true });
  // Header = first non-empty row.
  const hIdx = matrix.findIndex((r) => Array.isArray(r) && r.some((c) => c !== null && String(c).trim() !== ""));
  if (hIdx < 0) return { name, headers: [], rows: [] };
  const headers = (matrix[hIdx] as Cell[]).map((h) => canonical(normHeader(h)));
  const rows: RawRow[] = [];
  for (let i = hIdx + 1; i < matrix.length; i++) {
    const r = matrix[i] as Cell[] | undefined;
    if (!r || !r.some((c) => c !== null && String(c).trim() !== "")) continue; // blank rows ignored
    const data: Record<string, Cell> = {};
    headers.forEach((h, j) => {
      if (!h) return;
      let v = r[j] ?? null;
      if (h === "post_deadline" && typeof v === "number" && v > 20000 && v < 90000) v = excelSerialToIso(v);
      if (typeof v === "string") v = v.replace(/ /g, " ").trim();
      if (data[h] === undefined || data[h] === null || data[h] === "") data[h] = v;
    });
    rows.push({ row: range.s.r + i + 1, data });
  }
  return { name, headers: headers.filter(Boolean), rows };
}

export function parseWorkbook(buf: Uint8Array): RawRoster {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "array", cellDates: false, dense: false });
  } catch {
    throw new BadFileError("The file could not be read as an Excel workbook.");
  }
  if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0) {
    throw new BadFileError("The workbook has no sheets.");
  }
  const find = (want: string) => wb.SheetNames.find((n) => n.trim().toLowerCase() === want);
  const cName = find("creators");
  const iName = find("invitations");
  return {
    sheetNames: wb.SheetNames,
    creators: cName ? sheetToRaw(wb.Sheets[cName], cName) : undefined,
    invitations: iName ? sheetToRaw(wb.Sheets[iName], iName) : undefined,
  };
}

/** Accepts { creators:[...], invitations:[...] } (also Creators/Invitations keys). */
export function parseJsonRoster(body: unknown): RawRoster {
  if (!body || typeof body !== "object") throw new BadFileError("JSON body must be an object with creators and invitations.");
  const obj = body as Record<string, unknown>;
  const pick = (k: string) => {
    const key = Object.keys(obj).find((x) => x.trim().toLowerCase() === k);
    return key ? obj[key] : undefined;
  };
  const toSheet = (name: string, v: unknown): RawSheet | undefined => {
    if (!Array.isArray(v)) return undefined;
    const headers = new Set<string>();
    const rows: RawRow[] = [];
    v.forEach((item, i) => {
      if (!item || typeof item !== "object") return;
      const data: Record<string, Cell> = {};
      for (const [k, val] of Object.entries(item as Record<string, unknown>)) {
        const h = canonical(normHeader(k));
        headers.add(h);
        data[h] = val === undefined ? null : typeof val === "object" && val !== null ? JSON.stringify(val) : (val as Cell);
        if (typeof data[h] === "string") data[h] = (data[h] as string).trim();
      }
      if (Object.values(data).every((c) => c === null || String(c).trim() === "")) return;
      rows.push({ row: i + 2, data });
    });
    return { name, headers: [...headers], rows };
  };
  const names: string[] = [];
  const creators = toSheet("Creators", pick("creators"));
  const invitations = toSheet("Invitations", pick("invitations"));
  if (creators) names.push("Creators");
  if (invitations) names.push("Invitations");
  return { creators, invitations, sheetNames: names };
}
