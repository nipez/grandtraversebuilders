/**
 * Shared helpers for persisting form submissions to D1 and alerting via Resend.
 *
 * D1 binding name: DB (env.DB)
 * Secrets / env:
 *   RESEND_API_KEY   (required for email; missing key skips send but keeps the row)
 *   ALERT_EMAIL_TO   (optional; default nickperez@gmail.com)
 *   ALERT_EMAIL_FROM (optional; default alerts@send.grandtraversebuilders.com)
 *   CLAIM_NOTIFY_TO / CLAIM_NOTIFY_FROM — legacy aliases still honored
 */

const DEFAULT_ALERT_TO = "nickperez@gmail.com";
const DEFAULT_ALERT_FROM = "Grand Traverse Builders Alerts <alerts@send.grandtraversebuilders.com>";

const HONEYPOT_FIELDS = new Set(["company_website"]);
const STRIP_FROM_EMAIL = new Set(["cf-turnstile-response", "company_website"]);

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function parseBody(request) {
  const ct = request.headers.get("content-type") || "";
  if (ct.includes("application/json")) return await request.json();
  const form = await request.formData();
  return Object.fromEntries(form.entries());
}

/** True when the honeypot field is filled (treat as bot; do not persist). */
export function isHoneypot(data) {
  for (const key of HONEYPOT_FIELDS) {
    if (String(data?.[key] || "").trim()) return true;
  }
  return false;
}

export function requestMeta(request) {
  return {
    userAgent: request.headers.get("user-agent") || "",
    ipCountry: request.headers.get("cf-ipcountry") || "",
    ip: request.headers.get("cf-connecting-ip") || "",
  };
}

/**
 * Require the D1 binding. Missing binding must fail loudly — never fake success.
 * @returns {{ ok: true, db: D1Database } | { ok: false, response: Response }}
 */
export function requireDb(env) {
  if (!env || !env.DB) {
    console.error(
      "FATAL: D1 binding env.DB is missing. Configure [[d1_databases]] binding = \"DB\" in wrangler.toml and/or the Pages project bindings, then redeploy."
    );
    return {
      ok: false,
      response: json(
        {
          ok: false,
          error:
            "Submissions are temporarily unavailable (database not configured). Please email hello@grandtraversebuilders.com.",
        },
        503
      ),
    };
  }
  return { ok: true, db: env.DB };
}

function pickString(data, keys) {
  for (const key of keys) {
    const v = data?.[key];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return null;
}

/**
 * Insert one submission. Throws on D1 failure.
 * @returns {{ id: number, created_at: string }}
 */
export async function insertSubmission(db, { formType, data, meta }) {
  const raw = { ...data };
  // Never store Turnstile tokens.
  delete raw["cf-turnstile-response"];

  const submitterName = pickString(raw, ["contact_name", "name", "full_name", "submitter_name"]);
  const submitterEmail = pickString(raw, ["email", "submitter_email"]);
  const submitterPhone = pickString(raw, ["phone", "telephone", "submitter_phone"]);
  const businessSlug = pickString(raw, ["business_slug", "slug", "business"]);
  const businessId = pickString(raw, ["business_id", "listing_id"]);

  const result = await db
    .prepare(
      `INSERT INTO submissions (
        form_type, business_slug, business_id,
        submitter_name, submitter_email, submitter_phone,
        user_agent, ip_country, raw_payload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id, created_at`
    )
    .bind(
      formType,
      businessSlug,
      businessId,
      submitterName,
      submitterEmail,
      submitterPhone,
      meta?.userAgent || null,
      meta?.ipCountry || null,
      JSON.stringify(raw)
    )
    .first();

  if (!result || result.id == null) {
    throw new Error("D1 INSERT returned no row");
  }
  return { id: result.id, created_at: result.created_at };
}

function alertAddresses(env) {
  const to =
    (env.ALERT_EMAIL_TO || env.CLAIM_NOTIFY_TO || DEFAULT_ALERT_TO).trim() ||
    DEFAULT_ALERT_TO;
  const from =
    (env.ALERT_EMAIL_FROM || env.CLAIM_NOTIFY_FROM || DEFAULT_ALERT_FROM).trim() ||
    DEFAULT_ALERT_FROM;
  return { to, from };
}

function formatPayloadLines(data) {
  return Object.entries(data || {})
    .filter(([k]) => !STRIP_FROM_EMAIL.has(k))
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

/**
 * Send alert email via Resend. Failures are logged; never thrown to the caller
 * so a successful D1 write is never rolled back / reported as lost.
 */
export async function sendSubmissionAlert(env, { formType, data, meta, submissionId }) {
  if (!env.RESEND_API_KEY) {
    console.warn("RESEND_API_KEY not set — skipping alert email for submission", submissionId);
    return { sent: false, reason: "missing_api_key" };
  }

  const { to, from } = alertAddresses(env);
  const business =
    pickString(data, ["business_name", "business", "business_slug"]) || "(none)";
  const subject = `[GTB] New ${formType} submission #${submissionId}: ${business}`;
  const lines = formatPayloadLines(data);
  const text = [
    `New ${formType} submission on grandtraversebuilders.com`,
    ``,
    `Submission ID: ${submissionId}`,
    `Form type: ${formType}`,
    `IP country: ${meta?.ipCountry || "(unknown)"}`,
    `User-Agent: ${meta?.userAgent || "(unknown)"}`,
    ``,
    lines,
  ].join("\n");

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: pickString(data, ["email", "submitter_email"]) || undefined,
        subject,
        text,
      }),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      console.error("Resend alert failed:", r.status, body);
      return { sent: false, reason: `http_${r.status}` };
    }
    return { sent: true };
  } catch (e) {
    console.error("Resend alert error:", e && e.message);
    return { sent: false, reason: "exception" };
  }
}

/**
 * Persist + alert. Returns a JSON Response.
 * Success only when D1 insert succeeds. Email failures still return ok: true.
 */
export async function handleFormSubmission({ env, request, formType, data }) {
  const dbCheck = requireDb(env);
  if (!dbCheck.ok) return dbCheck.response;

  const meta = requestMeta(request);

  let inserted;
  try {
    inserted = await insertSubmission(dbCheck.db, { formType, data, meta });
  } catch (e) {
    console.error("D1 insert failed:", e && e.message, e);
    return json(
      {
        ok: false,
        error:
          "We could not save your submission. Please try again or email hello@grandtraversebuilders.com.",
      },
      500
    );
  }

  console.log(
    "submission saved:",
    JSON.stringify({
      id: inserted.id,
      form_type: formType,
      email: pickString(data, ["email", "submitter_email"]),
      business: pickString(data, ["business_name", "business_slug", "business"]),
    })
  );

  // Alert after persist; never fail the request if email blows up.
  await sendSubmissionAlert(env, {
    formType,
    data,
    meta,
    submissionId: inserted.id,
  });

  // Optional legacy webhook — fire-and-forget after persist.
  if (env.CLAIM_WEBHOOK_URL) {
    try {
      await fetch(env.CLAIM_WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: "grandtraversebuilders.com",
          form_type: formType,
          submission_id: inserted.id,
          ...data,
        }),
      });
    } catch (e) {
      console.error("webhook forward error:", e && e.message);
    }
  }

  return json({ ok: true, id: inserted.id });
}

export async function listSubmissions(db, { limit = 100 } = {}) {
  const capped = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const { results } = await db
    .prepare(
      `SELECT id, created_at, form_type, business_slug, business_id,
              submitter_name, submitter_email, submitter_phone,
              user_agent, ip_country, raw_payload
       FROM submissions
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT ?`
    )
    .bind(capped)
    .all();
  return results || [];
}
