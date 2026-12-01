// One-time Gmail OAuth: prints a refresh token for GOOGLE_REFRESH_TOKEN.
// Needs a Google Cloud OAuth client of type "Desktop app" (loopback redirect).
//   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run gmail:auth
import fs from "node:fs";
import http from "node:http";
import { GMAIL_SCOPES } from "../lib/gmail";

const id = process.env.GOOGLE_CLIENT_ID;
const secret = process.env.GOOGLE_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.");
  process.exit(1);
}
const port = 53682;
const redirect = `http://127.0.0.1:${port}/callback`;
const url =
  "https://accounts.google.com/o/oauth2/v2/auth?" +
  new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", scope: GMAIL_SCOPES.join(" "), access_type: "offline", prompt: "consent" });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", redirect);
  if (u.pathname !== "/callback") return res.end();
  const code = u.searchParams.get("code");
  if (!code) {
    res.end("No code returned. You can close this tab.");
    return;
  }
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  const j = (await r.json()) as { refresh_token?: string; access_token?: string; error?: string };
  if (!j.refresh_token || !j.access_token) {
    res.end(`Failed: ${j.error ?? "no refresh token"}`);
    console.error("No refresh token returned:", j.error);
    server.close();
    return;
  }
  const prof = (await (await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: `Bearer ${j.access_token}` } })).json()) as { emailAddress?: string };
  // Write to .env.local (git-ignored) instead of printing secrets.
  const file = ".env.local";
  const keep = (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "").split("\n").filter((l) => !/^(GOOGLE_REFRESH_TOKEN|GMAIL_SENDER)=/.test(l));
  keep.push(`GOOGLE_REFRESH_TOKEN=${j.refresh_token}`, `GMAIL_SENDER=${prof.emailAddress ?? ""}`);
  fs.writeFileSync(file, keep.filter((l, i, a) => l !== "" || i < a.length - 1).join("\n") + "\n");
  res.end("Gmail connected. You can close this tab.");
  console.log(`Saved GOOGLE_REFRESH_TOKEN and GMAIL_SENDER (${prof.emailAddress}) to .env.local`);
  server.close();
});
server.listen(port, "127.0.0.1", () => console.log(`Open this URL, sign in with the sending Gmail account and allow access:\n\n${url}\n`));
