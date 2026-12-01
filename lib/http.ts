import { after, NextResponse } from "next/server";
import { config } from "./config";

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function errorJson(status: number, code: string, message: string) {
  return json({ ok: false, errors: [{ code, sheet: null, row: null, message }] }, status);
}

/** Wrap a handler so unexpected failures become a clear JSON 503, never an HTML crash page. */
export function safe<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      console.error(`[api] unhandled: ${(e as Error)?.name}: ${String((e as Error)?.message ?? "").slice(0, 120).replace(/[\w.+-]+@[\w.-]+/g, "<email>")}`);
      return errorJson(503, "TEMPORARY_FAILURE", "Something went wrong on our side. Nothing was lost; please try again.");
    }
  };
}

export function hasCronSecret(req: Request): boolean {
  const secret = config.cronSecret;
  if (!secret) return false;
  const h = req.headers.get("x-cron-secret") || "";
  const auth = req.headers.get("authorization") || "";
  return h === secret || auth === `Bearer ${secret}`;
}

/** Schedule work after the response; falls back to fire-and-forget outside Next (tests, scripts). */
export function later(fn: () => Promise<unknown>) {
  try {
    after(fn);
  } catch {
    void fn().catch(() => undefined);
  }
}
