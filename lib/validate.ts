// Validates a parsed roster against the brief (B12) and section 10's codes.
// Reports every problem at once; nothing is sent when anything is wrong.
import type { RawRoster, RawSheet, Cell } from "./parse";

export type ErrorCode =
  | "BAD_FILE"
  | "MISSING_SHEET"
  | "MISSING_COLUMN"
  | "EMPTY_SHEET"
  | "UNKNOWN_CREATOR"
  | "CREATOR_NO_EMAIL"
  | "INVALID_EMAIL"
  | "NO_MANAGER_EMAIL"
  | "INVALID_MANAGER_EMAIL"
  | "DUPLICATE_INVITE_ID"
  | "DUPLICATE_CREATOR_ID"
  | "INVALID_FEE"
  | "MAX_BELOW_STANDARD"
  | "MISSING_REQUIRED_FIELD"
  | "NO_FILE"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_TYPE";

export interface ValidationError {
  code: ErrorCode;
  sheet: string | null;
  row: number | null;
  invite_id?: string;
  creator_id?: string;
  column?: string;
  message: string;
}

export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
  row: number;
}
export interface Invitation {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  row: number;
}

export type ValidationResult =
  | { ok: true; creators: Creator[]; invitations: Invitation[]; managerEmails: string[] }
  | { ok: false; errors: ValidationError[]; managerEmails: string[] };

export const CREATOR_COLUMNS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"] as const;
export const INVITATION_COLUMNS = [
  "invite_id",
  "creator_id",
  "campaign",
  "deliverables",
  "post_deadline",
  "manager_email",
] as const;

const EMAIL_RE = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[^\s@<>(),;:"\[\]]{2,}$/;
export function isEmail(s: string): boolean {
  return EMAIL_RE.test(s);
}

function text(c: Cell | undefined): string {
  if (c === null || c === undefined) return "";
  return String(c).trim();
}

/** Parses "₹12,000", "Rs. 12000", "12000.00", 12000 → 12000. Returns null when not a fee. */
export function parseFee(c: Cell | undefined): number | null {
  if (c === null || c === undefined) return null;
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  const s = String(c)
    .trim()
    .replace(/^(₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*(₹|rs\.?|inr|\/-)$/i, "")
    .replace(/,/g, "")
    .trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function validateRoster(raw: RawRoster, opts: { strictCreatorEmail: boolean }): ValidationResult {
  const errors: ValidationError[] = [];
  const managerEmails = new Set<string>();

  const C = "Creators";
  const I = "Invitations";
  if (!raw.creators) {
    errors.push({
      code: "MISSING_SHEET",
      sheet: C,
      row: null,
      message: `The workbook has no sheet called "Creators" (found: ${raw.sheetNames.join(", ") || "none"}).`,
    });
  }
  if (!raw.invitations) {
    errors.push({
      code: "MISSING_SHEET",
      sheet: I,
      row: null,
      message: `The workbook has no sheet called "Invitations" (found: ${raw.sheetNames.join(", ") || "none"}).`,
    });
  }

  const checkColumns = (sheet: RawSheet | undefined, name: string, cols: readonly string[]) => {
    if (!sheet) return false;
    let ok = true;
    for (const col of cols) {
      if (!sheet.headers.includes(col)) {
        ok = false;
        errors.push({ code: "MISSING_COLUMN", sheet: name, row: 1, column: col, message: `The ${name} sheet is missing the "${col}" column.` });
      }
    }
    if (sheet.rows.length === 0) {
      ok = false;
      errors.push({ code: "EMPTY_SHEET", sheet: name, row: null, message: `The ${name} sheet has no data rows.` });
    }
    return ok;
  };
  const creatorsOk = checkColumns(raw.creators, C, CREATOR_COLUMNS);
  const invitesOk = checkColumns(raw.invitations, I, INVITATION_COLUMNS);

  // Collect manager emails early so a file-problem email can still reach someone.
  for (const r of raw.invitations?.rows ?? []) {
    const m = text(r.data.manager_email).toLowerCase();
    if (m && isEmail(m)) managerEmails.add(m);
  }

  const creators: Creator[] = [];
  const creatorById = new Map<string, Creator>();
  const creatorRowsById = new Map<string, number>();
  if (raw.creators && raw.creators.headers.includes("creator_id")) {
    for (const r of raw.creators.rows) {
      const id = text(r.data.creator_id);
      const name = text(r.data.name);
      const email = text(r.data.email).toLowerCase();
      const niche = text(r.data.niche);
      const std = parseFee(r.data.standard_fee);
      const max = parseFee(r.data.max_fee);
      let rowOk = true;
      if (!id) {
        rowOk = false;
        errors.push({ code: "MISSING_REQUIRED_FIELD", sheet: C, row: r.row, column: "creator_id", message: `Creators row ${r.row} has no creator_id.` });
      } else if (creatorRowsById.has(id.toLowerCase())) {
        rowOk = false;
        errors.push({
          code: "DUPLICATE_CREATOR_ID",
          sheet: C,
          row: r.row,
          creator_id: id,
          message: `Creator ${id} appears twice (rows ${creatorRowsById.get(id.toLowerCase())} and ${r.row}).`,
        });
      }
      if (id && !creatorRowsById.has(id.toLowerCase())) creatorRowsById.set(id.toLowerCase(), r.row);
      if (raw.creators.headers.includes("name") && !name) {
        rowOk = false;
        errors.push({ code: "MISSING_REQUIRED_FIELD", sheet: C, row: r.row, creator_id: id || undefined, column: "name", message: `Creator ${id || `on row ${r.row}`} has no name.` });
      }
      if (raw.creators.headers.includes("email")) {
        if (!email) {
          rowOk = false;
          // Strict mode reports here; otherwise only invited creators are reported below.
          if (opts.strictCreatorEmail) {
            errors.push({ code: "CREATOR_NO_EMAIL", sheet: C, row: r.row, creator_id: id || undefined, column: "email", message: `Creator ${id || `on row ${r.row}`}${name ? ` (${name})` : ""} has no email address.` });
          }
        } else if (!isEmail(email)) {
          rowOk = false;
          errors.push({ code: "INVALID_EMAIL", sheet: C, row: r.row, creator_id: id || undefined, column: "email", message: `Creator ${id || `on row ${r.row}`} has an email that does not look valid: "${email}".` });
        }
      }
      if (raw.creators.headers.includes("standard_fee") && (std === null || std <= 0)) {
        rowOk = false;
        errors.push({ code: "INVALID_FEE", sheet: C, row: r.row, creator_id: id || undefined, column: "standard_fee", message: `Creator ${id || `on row ${r.row}`} has a standard_fee that is not a positive number ("${text(r.data.standard_fee)}").` });
      }
      if (raw.creators.headers.includes("max_fee") && (max === null || max <= 0)) {
        rowOk = false;
        errors.push({ code: "INVALID_FEE", sheet: C, row: r.row, creator_id: id || undefined, column: "max_fee", message: `Creator ${id || `on row ${r.row}`} has a max_fee that is not a positive number ("${text(r.data.max_fee)}").` });
      }
      if (std !== null && max !== null && std > 0 && max > 0 && max < std) {
        rowOk = false;
        errors.push({ code: "MAX_BELOW_STANDARD", sheet: C, row: r.row, creator_id: id || undefined, message: `Creator ${id} has a max_fee (${max}) lower than the standard_fee (${std}).` });
      }
      const c: Creator = { creator_id: id, name, email, niche, standard_fee: std ?? 0, max_fee: max ?? 0, row: r.row };
      if (id && !creatorById.has(id.toLowerCase())) creatorById.set(id.toLowerCase(), c);
      if (rowOk) creators.push(c);
    }
  }

  const invitations: Invitation[] = [];
  const inviteRows = new Map<string, number>();
  if (raw.invitations && raw.invitations.headers.includes("invite_id")) {
    for (const r of raw.invitations.rows) {
      const inviteId = text(r.data.invite_id);
      const creatorId = text(r.data.creator_id);
      const manager = text(r.data.manager_email).toLowerCase();
      const ref = inviteId || `row ${r.row}`;
      if (!inviteId) {
        errors.push({ code: "MISSING_REQUIRED_FIELD", sheet: I, row: r.row, column: "invite_id", message: `Invitations row ${r.row} has no invite_id.` });
      } else if (inviteRows.has(inviteId.toUpperCase())) {
        errors.push({ code: "DUPLICATE_INVITE_ID", sheet: I, row: r.row, invite_id: inviteId, message: `Invite ${inviteId} appears twice (rows ${inviteRows.get(inviteId.toUpperCase())} and ${r.row}).` });
      } else {
        inviteRows.set(inviteId.toUpperCase(), r.row);
      }
      if (raw.invitations.headers.includes("creator_id")) {
        if (!creatorId) {
          errors.push({ code: "MISSING_REQUIRED_FIELD", sheet: I, row: r.row, invite_id: inviteId || undefined, column: "creator_id", message: `Invite ${ref} does not name a creator.` });
        } else if (raw.creators && raw.creators.headers.includes("creator_id")) {
          const c = creatorById.get(creatorId.toLowerCase());
          if (!c) {
            errors.push({ code: "UNKNOWN_CREATOR", sheet: I, row: r.row, invite_id: inviteId || undefined, creator_id: creatorId, message: `Invite ${ref} is for creator ${creatorId}, who is not on the Creators sheet.` });
          } else if (!opts.strictCreatorEmail && !c.email && raw.creators.headers.includes("email")) {
            errors.push({ code: "CREATOR_NO_EMAIL", sheet: C, row: c.row, creator_id: c.creator_id, invite_id: inviteId || undefined, message: `Invite ${ref} is for ${c.creator_id}${c.name ? ` (${c.name})` : ""}, who has no email address.` });
          }
        }
      }
      if (raw.invitations.headers.includes("manager_email")) {
        if (!manager) {
          errors.push({ code: "NO_MANAGER_EMAIL", sheet: I, row: r.row, invite_id: inviteId || undefined, column: "manager_email", message: `Invite ${ref} has no manager email.` });
        } else if (!isEmail(manager)) {
          errors.push({ code: "INVALID_MANAGER_EMAIL", sheet: I, row: r.row, invite_id: inviteId || undefined, column: "manager_email", message: `Invite ${ref} has a manager email that does not look valid: "${manager}".` });
        }
      }
      for (const f of ["campaign", "deliverables", "post_deadline"] as const) {
        if (raw.invitations.headers.includes(f) && !text(r.data[f])) {
          errors.push({ code: "MISSING_REQUIRED_FIELD", sheet: I, row: r.row, invite_id: inviteId || undefined, column: f, message: `Invite ${ref} has no ${f.replace("_", " ")}.` });
        }
      }
      invitations.push({
        invite_id: inviteId,
        creator_id: creatorId,
        campaign: text(r.data.campaign),
        deliverables: text(r.data.deliverables),
        post_deadline: text(r.data.post_deadline),
        manager_email: manager,
        row: r.row,
      });
    }
  }

  if (errors.length > 0 || !creatorsOk || !invitesOk) {
    return { ok: false, errors: sortErrors(errors), managerEmails: [...managerEmails] };
  }
  return { ok: true, creators, invitations, managerEmails: [...managerEmails] };
}

function sortErrors(errors: ValidationError[]): ValidationError[] {
  const sheetOrder = (s: string | null) => (s === null ? 0 : s === "Creators" ? 1 : 2);
  return [...errors].sort((a, b) => sheetOrder(a.sheet) - sheetOrder(b.sheet) || (a.row ?? 0) - (b.row ?? 0));
}

/** Plain-language list for the manager email and the UI. */
export function describeErrors(errors: ValidationError[]): string {
  return errors
    .map((e) => {
      const where = e.sheet ? `${e.sheet}${e.row ? `, row ${e.row}` : ""}` : "File";
      return `- ${where}: ${e.message} [${e.code}]`;
    })
    .join("\n");
}
