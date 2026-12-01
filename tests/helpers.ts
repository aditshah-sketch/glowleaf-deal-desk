import { PGlite } from "@electric-sql/pglite";
import * as XLSX from "xlsx";
import { setDb, wrapPglite, getDb } from "@/lib/db";
import { setAiImpl } from "@/lib/ai";
import { setSender } from "@/lib/mail";
import { POST as uploadPOST } from "@/app/api/upload/route";
import { POST as validatePOST } from "@/app/api/validate/route";
import { POST as inboundPOST } from "@/app/api/inbound/route";
import { POST as tickPOST } from "@/app/api/tick/route";
import { GET as outboxGET } from "@/app/api/outbox/route";
import { GET as summaryGET } from "@/app/api/batches/[id]/summary/route";
import { GET as batchGET } from "@/app/api/batches/[id]/route";

export const C_HEAD = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const I_HEAD = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
type Rows = (string | number | null)[][];

export async function freshDb() {
  setAiImpl(null);
  setSender(null);
  const pg = new PGlite();
  setDb(wrapPglite(pg as never));
  await getDb();
}

export function workbook(sheets: Record<string, Rows>): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

export function roster(creators: Rows, invites: Rows) {
  return workbook({ Creators: [C_HEAD, ...creators], Invitations: [I_HEAD, ...invites] });
}

export const RIYA: (string | number)[] = ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000];
export const inviteRow = (id: string, cid: string, mgr = "manager@example.com") => [id, cid, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", mgr];

export function multipart(bytes: Uint8Array, fields: Record<string, string> = {}, filename = "roster.xlsx", url = "http://localhost/api/upload") {
  const fd = new FormData();
  fd.append("file", new File([bytes as BlobPart], filename, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return new Request(url, { method: "POST", body: fd });
}

export async function upload(bytes: Uint8Array, fields: Record<string, string> = {}, filename = "roster.xlsx") {
  const res = await uploadPOST(multipart(bytes, fields, filename));
  return { status: res.status, body: (await res.json()) as any };
}

export async function validate(bytes: Uint8Array, filename = "roster.xlsx") {
  const res = await validatePOST(multipart(bytes, {}, filename, "http://localhost/api/validate"));
  return { status: res.status, body: (await res.json()) as any };
}

export async function reply(body: Record<string, unknown>) {
  const res = await inboundPOST(new Request("http://localhost/api/inbound", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as any };
}

export async function tickFF(seconds: number, batchId?: string) {
  const res = await tickPOST(
    new Request("http://localhost/api/tick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fast_forward_seconds: seconds, batch_id: batchId }) }),
  );
  return { status: res.status, body: (await res.json()) as any };
}

export async function outbox(batchId?: string) {
  const res = await outboxGET(new Request(`http://localhost/api/outbox${batchId ? `?batch_id=${batchId}&tick=0` : ""}`));
  return ((await res.json()) as any).emails as any[];
}

export async function allOutbound() {
  const db = await getDb();
  return db.query<any>(`select * from messages where direction='OUT' order by created_at asc`);
}

export async function summary(batchId: string, format?: string) {
  const res = await summaryGET(new Request(`http://localhost/api/batches/${batchId}/summary${format ? `?format=${format}` : ""}`), { params: Promise.resolve({ id: batchId }) });
  return { status: res.status, text: await res.text() };
}

export async function batch(batchId: string) {
  const res = await batchGET(new Request(`http://localhost/api/batches/${batchId}?include=messages,decisions&tick=0`), { params: Promise.resolve({ id: batchId }) });
  return (await res.json()) as any;
}
