// Cloudflare Pages Function: POST /api/claim
// Receives "Claim your listing" submissions from claim.html.
//
// Persistence (required):
//   Writes every real submission to Cloudflare D1 via binding env.DB.
//   Success is returned only after a successful D1 insert.
//   If env.DB is missing, logs FATAL and returns 503 (never fake success).
//
// Alert email (best-effort after insert):
//   RESEND_API_KEY — Pages secret
//   Default to: nickperez@gmail.com
//   Default from: alerts@send.grandtraversebuilders.com (verified Resend domain)
//   Optional overrides: ALERT_EMAIL_TO / ALERT_EMAIL_FROM
//   (legacy: CLAIM_NOTIFY_TO / CLAIM_NOTIFY_FROM)
//
// Optional: TURNSTILE_SECRET, CLAIM_WEBHOOK_URL

import {
  handleFormSubmission,
  isHoneypot,
  json,
  parseBody,
} from "../_lib/submissions.js";

const REQUIRED = ["contact_name", "email", "business_name", "trade"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function verifyTurnstile(secret, token, ip) {
  if (!secret) return true; // not configured -> skip
  if (!token) return false;
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
    });
    const data = await r.json();
    return !!data.success;
  } catch {
    return false;
  }
}

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await parseBody(request);
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  // Honeypot: real users never fill this. Silent ok without persisting.
  if (isHoneypot(data)) return json({ ok: true });

  const missing = REQUIRED.filter((f) => !String(data[f] || "").trim());
  if (missing.length) {
    return json({ ok: false, error: `Missing required fields: ${missing.join(", ")}` }, 422);
  }
  if (!EMAIL_RE.test(String(data.email).trim())) {
    return json({ ok: false, error: "Please enter a valid email address." }, 422);
  }

  const ip = request.headers.get("cf-connecting-ip") || "";
  const ok = await verifyTurnstile(env.TURNSTILE_SECRET, data["cf-turnstile-response"], ip);
  if (!ok) return json({ ok: false, error: "Spam check failed. Please try again." }, 403);

  return handleFormSubmission({
    env,
    request,
    formType: "claim",
    data,
  });
}

export async function onRequestGet() {
  return json({ ok: false, error: "Method not allowed." }, 405);
}
