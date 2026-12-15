// Cloudflare Pages Function: GET /admin
// Password-protected list of form submissions (newest first).
//
// Auth: HTTP Basic with any username and password === ADMIN_PASSWORD (Pages secret).
// If ADMIN_PASSWORD is unset, access is denied (503) — never open the list publicly.
//
// Responses are always Cache-Control: no-store and X-Robots-Tag: noindex, nofollow.

import { listSubmissions, requireDb } from "./_lib/submissions.js";

const NO_STORE_HEADERS = {
  "cache-control": "no-store, no-cache, must-revalidate, private",
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
};

function html(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...NO_STORE_HEADERS,
      ...extra,
    },
  });
}

function unauthorized() {
  return html("<!doctype html><title>Auth required</title><p>Authentication required.</p>", 401, {
    "WWW-Authenticate": 'Basic realm="GTB Admin", charset="UTF-8"',
  });
}

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) {
    let diff = ba.length ^ bb.length;
    const n = Math.max(ba.length, bb.length);
    for (let i = 0; i < n; i++) {
      diff |= (ba[i] || 0) ^ (bb[i] || 0);
    }
    return false;
  }
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

/** Exported for unit tests. */
export function checkBasicAuth(header, password) {
  if (!header || !header.startsWith("Basic ")) return false;
  let decoded;
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  const colon = decoded.indexOf(":");
  if (colon < 0) return false;
  const pass = decoded.slice(colon + 1);
  return timingSafeEqual(pass, password);
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function prettyPayload(raw) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return String(raw || "");
  }
}

function renderPage(rows) {
  const items = rows
    .map((row) => {
      const title = escapeHtml(
        row.submitter_name ||
          row.submitter_email ||
          row.business_slug ||
          `Submission #${row.id}`
      );
      return `<article class="card">
  <header>
    <div class="meta">
      <span class="id">#${escapeHtml(row.id)}</span>
      <span class="type">${escapeHtml(row.form_type)}</span>
      <time datetime="${escapeHtml(row.created_at)}">${escapeHtml(row.created_at)}</time>
      ${row.ip_country ? `<span class="country">${escapeHtml(row.ip_country)}</span>` : ""}
    </div>
    <h2>${title}</h2>
    <p class="who">
      ${row.submitter_email ? `<a href="mailto:${escapeHtml(row.submitter_email)}">${escapeHtml(row.submitter_email)}</a>` : ""}
      ${row.submitter_phone ? ` · ${escapeHtml(row.submitter_phone)}` : ""}
      ${row.business_slug ? ` · slug: ${escapeHtml(row.business_slug)}` : ""}
      ${row.business_id ? ` · id: ${escapeHtml(row.business_id)}` : ""}
    </p>
  </header>
  <pre>${escapeHtml(prettyPayload(row.raw_payload))}</pre>
  ${row.user_agent ? `<p class="ua">${escapeHtml(row.user_agent)}</p>` : ""}
</article>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex, nofollow"/>
  <title>Submissions — GTB Admin</title>
  <style>
    :root { color-scheme: light; --bg:#f6f3ee; --ink:#1a2429; --muted:#5c6b73; --line:#d9d2c6; --card:#fff; --accent:#9a5b2e; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: "IBM Plex Sans", "Segoe UI", sans-serif; background: linear-gradient(180deg,#ebe4d8 0%, var(--bg) 28%, #eef2f0 100%); color: var(--ink); min-height: 100vh; }
    main { max-width: 920px; margin: 0 auto; padding: 32px 20px 64px; }
    h1 { font-family: "IBM Plex Serif", Georgia, serif; font-weight: 600; font-size: 1.75rem; margin: 0 0 6px; }
    .sub { color: var(--muted); margin: 0 0 28px; font-size: .95rem; }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 18px 18px 14px; margin-bottom: 16px; box-shadow: 0 1px 0 rgba(26,36,41,.04); }
    .meta { display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center; font-size:.78rem; color: var(--muted); margin-bottom: 8px; }
    .type { background: rgba(154,91,46,.1); color: var(--accent); padding: 2px 8px; border-radius: 999px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
    .id { font-variant-numeric: tabular-nums; }
    h2 { font-size: 1.1rem; margin: 0 0 6px; }
    .who { margin: 0 0 12px; color: var(--muted); font-size: .9rem; }
    .who a { color: var(--accent); }
    pre { margin: 0; padding: 12px; background: #f4f1ea; border-radius: 8px; overflow: auto; font-size: .8rem; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
    .ua { margin: 10px 0 0; font-size: .72rem; color: var(--muted); word-break: break-all; }
    .empty { padding: 40px 20px; text-align: center; color: var(--muted); border: 1px dashed var(--line); border-radius: 10px; background: rgba(255,255,255,.6); }
  </style>
</head>
<body>
<main>
  <h1>Submissions</h1>
  <p class="sub">${rows.length} most recent · Grand Traverse Builders · not for public crawl</p>
  ${rows.length ? items : `<div class="empty">No submissions yet.</div>`}
</main>
</body>
</html>`;
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return html("<!doctype html><title>Method not allowed</title><p>Method not allowed.</p>", 405);
  }

  if (!env.ADMIN_PASSWORD) {
    console.error("FATAL: ADMIN_PASSWORD is not set — refusing /admin access.");
    return html(
      `<!doctype html><title>Admin unavailable</title><meta name="robots" content="noindex, nofollow"/><p>Admin is not configured.</p>`,
      503
    );
  }

  const auth = request.headers.get("Authorization") || "";
  if (!checkBasicAuth(auth, env.ADMIN_PASSWORD)) {
    return unauthorized();
  }

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers: { ...NO_STORE_HEADERS } });
  }

  const dbCheck = requireDb(env);
  if (!dbCheck.ok) {
    return html(
      `<!doctype html><title>Admin unavailable</title><meta name="robots" content="noindex, nofollow"/><p>Database binding missing (env.DB).</p>`,
      503
    );
  }

  try {
    const rows = await listSubmissions(dbCheck.db, { limit: 200 });
    return html(renderPage(rows));
  } catch (e) {
    console.error("admin list failed:", e && e.message);
    return html(
      `<!doctype html><title>Admin error</title><meta name="robots" content="noindex, nofollow"/><p>Could not load submissions.</p>`,
      500
    );
  }
}
