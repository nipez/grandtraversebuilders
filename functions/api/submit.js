// Cloudflare Pages Function: POST /api/submit
// Generic form submission endpoint for contact / listing / other forms.
//
// Body: JSON or form-urlencoded. Include form_type (or type) to label the form.
// Defaults to form_type "form" when omitted.
// Same D1 + Resend behavior as /api/claim (see functions/_lib/submissions.js).

import {
  handleFormSubmission,
  isHoneypot,
  json,
  parseBody,
} from "../_lib/submissions.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await parseBody(request);
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  if (isHoneypot(data)) return json({ ok: true });

  const formType = String(data.form_type || data.type || "form")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .slice(0, 64) || "form";

  // Soft validation: if an email is present, it must look valid.
  const email = data.email || data.submitter_email;
  if (email != null && String(email).trim() && !EMAIL_RE.test(String(email).trim())) {
    return json({ ok: false, error: "Please enter a valid email address." }, 422);
  }

  // Reject empty payloads (no useful fields beyond meta).
  const useful = Object.entries(data).filter(
    ([k, v]) =>
      !["form_type", "type", "cf-turnstile-response", "company_website"].includes(k) &&
      String(v || "").trim()
  );
  if (!useful.length) {
    return json({ ok: false, error: "Empty submission." }, 422);
  }

  return handleFormSubmission({
    env,
    request,
    formType,
    data,
  });
}

export async function onRequestGet() {
  return json({ ok: false, error: "Method not allowed." }, 405);
}
