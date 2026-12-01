// Turns an HTTP request into a roster. Accepts multipart (any file field),
// a raw xlsx body, base64 JSON, or a JSON roster. Never throws on bad input.
import { config } from "./config";
import { BadFileError, isOle, isZip, parseJsonRoster, parseWorkbook, type RawRoster } from "./parse";
import type { ValidationError } from "./validate";

export interface RosterInput {
  raw: RawRoster;
  filename: string | null;
  fields: Record<string, string>;
}
export interface InputFailure {
  status: 400 | 413 | 415 | 422;
  errors: ValidationError[];
  fields: Record<string, string>;
  filename: string | null;
}

const SPREADSHEET_EXT = /\.(xlsx|xlsm|xls)$/i;

function fail(status: InputFailure["status"], code: ValidationError["code"], message: string, fields: Record<string, string> = {}, filename: string | null = null): InputFailure {
  return { status, errors: [{ code, sheet: null, row: null, message }], fields, filename };
}

function fromBytes(bytes: Uint8Array, filename: string | null, fields: Record<string, string>, contentType = ""): RosterInput | InputFailure {
  if (bytes.byteLength === 0) return fail(400, "NO_FILE", "The uploaded file is empty.", fields, filename);
  if (bytes.byteLength > config.maxUploadBytes) return fail(413, "FILE_TOO_LARGE", `The file is larger than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`, fields, filename);
  const looksSheet = isZip(bytes) || isOle(bytes);
  const namedSheet = filename ? SPREADSHEET_EXT.test(filename) : /spreadsheet|excel|officedocument/i.test(contentType);
  if (!looksSheet) {
    if (namedSheet) return fail(422, "BAD_FILE", "The file is named like an Excel workbook but could not be read. Please re-save it as .xlsx.", fields, filename);
    return fail(415, "UNSUPPORTED_TYPE", "Please upload an Excel .xlsx file (use the template).", fields, filename);
  }
  if (filename && !SPREADSHEET_EXT.test(filename) && !/\.(zip|bin)$/i.test(filename) && /\.[a-z0-9]{2,5}$/i.test(filename)) {
    return fail(415, "UNSUPPORTED_TYPE", `"${filename}" is not an Excel file. Please upload an .xlsx file.`, fields, filename);
  }
  try {
    return { raw: parseWorkbook(bytes), filename, fields };
  } catch (e) {
    if (e instanceof BadFileError) return fail(422, "BAD_FILE", e.message, fields, filename);
    return fail(422, "BAD_FILE", "The file could not be read as an Excel workbook.", fields, filename);
  }
}

function pickFields(obj: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = String(v);
  }
  return out;
}

export async function readRoster(req: Request): Promise<RosterInput | InputFailure> {
  const ct = (req.headers.get("content-type") || "").toLowerCase();
  const len = Number(req.headers.get("content-length") || "0");
  if (len && len > config.maxUploadBytes + 64 * 1024) return fail(413, "FILE_TOO_LARGE", `The file is larger than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`);
  const url = new URL(req.url);
  const query: Record<string, string> = {};
  url.searchParams.forEach((v, k) => (query[k] = v));

  try {
    if (ct.includes("multipart/form-data")) {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return fail(400, "NO_FILE", "The upload could not be read. Send the file as multipart field \"file\".", query);
      }
      const fields: Record<string, string> = { ...query };
      let file: File | null = null;
      for (const [k, v] of form.entries()) {
        if (typeof v === "string") fields[k] = v;
        else if (!file || k === "file") file = v as File;
      }
      if (!file) return fail(400, "NO_FILE", "No file was attached. Send the roster as multipart field \"file\".", fields);
      if (file.size > config.maxUploadBytes) return fail(413, "FILE_TOO_LARGE", `The file is larger than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB.`, fields, file.name || null);
      const bytes = new Uint8Array(await file.arrayBuffer());
      return fromBytes(bytes, file.name || null, fields, file.type);
    }

    if (ct.includes("application/json")) {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return fail(400, "NO_FILE", "The JSON body could not be parsed.", query);
      }
      if (!body || typeof body !== "object") return fail(400, "NO_FILE", "Send a file, or JSON with creators and invitations.", query);
      const obj = body as Record<string, unknown>;
      const fields = { ...query, ...pickFields(obj) };
      const b64 = obj.file_base64 ?? obj.fileBase64 ?? obj.file ?? obj.content_base64;
      if (typeof b64 === "string" && b64.length > 0) {
        const clean = b64.replace(/^data:[^,]*,/, "");
        let bytes: Uint8Array;
        try {
          bytes = new Uint8Array(Buffer.from(clean, "base64"));
        } catch {
          return fail(422, "BAD_FILE", "file_base64 is not valid base64.", fields);
        }
        const name = typeof obj.filename === "string" ? obj.filename : null;
        return fromBytes(bytes, name, fields);
      }
      const keys = Object.keys(obj).map((k) => k.toLowerCase());
      if (keys.includes("creators") || keys.includes("invitations")) {
        try {
          return { raw: parseJsonRoster(obj), filename: "roster.json", fields };
        } catch (e) {
          return fail(422, "BAD_FILE", (e as Error).message, fields);
        }
      }
      return fail(400, "NO_FILE", "No file found. Send multipart field \"file\", a raw .xlsx body, file_base64, or creators/invitations JSON.", fields);
    }

    // Raw body (application/octet-stream, xlsx mime type, or anything else).
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.byteLength === 0) return fail(400, "NO_FILE", "No file was sent. Send the roster as multipart field \"file\" or as the raw .xlsx body.", query);
    const name = req.headers.get("x-filename") || query.filename || null;
    return fromBytes(buf, name, query, ct);
  } catch {
    return fail(400, "NO_FILE", "The upload could not be read.", query);
  }
}

export function parseMode(v: string | undefined): "close_fast" | "save_money" {
  const s = (v || "").toLowerCase().replace(/[\s-]/g, "_");
  return s === "save_money" ? "save_money" : "close_fast";
}

export function parsePositiveInt(v: string | undefined): number | null {
  if (v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}
