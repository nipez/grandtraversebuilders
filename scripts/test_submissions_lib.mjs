#!/usr/bin/env node
/**
 * Local smoke tests for functions/_lib/submissions.js (no network, no real D1).
 * Run: node scripts/test_submissions_lib.mjs
 */

import assert from "node:assert/strict";
import {
  isHoneypot,
  json,
  requireDb,
  insertSubmission,
  listSubmissions,
  sendSubmissionAlert,
  handleFormSubmission,
} from "../functions/_lib/submissions.js";

let passed = 0;
function ok(name) {
  passed += 1;
  console.log("ok -", name);
}

// --- honeypot ---
assert.equal(isHoneypot({ company_website: "http://spam" }), true);
assert.equal(isHoneypot({ contact_name: "Nick" }), false);
ok("honeypot detection");

// --- requireDb ---
{
  const missing = requireDb({});
  assert.equal(missing.ok, false);
  assert.equal(missing.response.status, 503);
  const body = await missing.response.json();
  assert.equal(body.ok, false);
  ok("requireDb fails loudly when binding missing");
}

// --- mock D1 ---
function mockDb(seed = []) {
  const rows = [...seed];
  return {
    rows,
    prepare(sql) {
      const self = {
        _binds: [],
        bind(...args) {
          self._binds = args;
          return self;
        },
        async first() {
          if (/INSERT INTO submissions/i.test(sql)) {
            const [
              form_type,
              business_slug,
              business_id,
              submitter_name,
              submitter_email,
              submitter_phone,
              user_agent,
              ip_country,
              raw_payload,
            ] = self._binds;
            const row = {
              id: rows.length + 1,
              created_at: "2026-12-15T00:00:00.000Z",
              form_type,
              business_slug,
              business_id,
              submitter_name,
              submitter_email,
              submitter_phone,
              user_agent,
              ip_country,
              raw_payload,
            };
            rows.unshift(row);
            return { id: row.id, created_at: row.created_at };
          }
          return null;
        },
        async all() {
          const limit = self._binds[0] ?? 100;
          return { results: rows.slice(0, limit) };
        },
      };
      return self;
    },
  };
}

{
  const db = mockDb();
  const inserted = await insertSubmission(db, {
    formType: "claim",
    data: {
      contact_name: "Test User",
      email: "test@example.com",
      phone: "231-555-0100",
      business_name: "Test Builders",
      business_slug: "test-builders",
      trade: "Roofing",
      "cf-turnstile-response": "should-not-store",
    },
    meta: { userAgent: "test-agent", ipCountry: "US" },
  });
  assert.equal(inserted.id, 1);
  assert.equal(db.rows[0].submitter_email, "test@example.com");
  assert.equal(db.rows[0].business_slug, "test-builders");
  const payload = JSON.parse(db.rows[0].raw_payload);
  assert.equal(payload.business_name, "Test Builders");
  assert.equal(payload["cf-turnstile-response"], undefined);
  ok("insertSubmission stores fields and strips turnstile token");
}

{
  const db = mockDb([
    {
      id: 2,
      created_at: "2026-12-15T01:00:00.000Z",
      form_type: "claim",
      business_slug: null,
      business_id: null,
      submitter_name: "A",
      submitter_email: "a@example.com",
      submitter_phone: null,
      user_agent: null,
      ip_country: "US",
      raw_payload: "{}",
    },
  ]);
  const listed = await listSubmissions(db, { limit: 10 });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, 2);
  ok("listSubmissions returns rows");
}

{
  const r = json({ ok: true }, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  ok("json helper sets cache-control no-store");
}

{
  // Email without API key must not throw; record path still "succeeds" at alert layer.
  const result = await sendSubmissionAlert(
    {},
    {
      formType: "claim",
      data: { email: "x@example.com", business_name: "X" },
      meta: {},
      submissionId: 99,
    }
  );
  assert.equal(result.sent, false);
  assert.equal(result.reason, "missing_api_key");
  ok("sendSubmissionAlert skips when RESEND_API_KEY missing");
}

{
  const db = mockDb();
  const env = { DB: db };
  const request = new Request("https://example.com/api/claim", {
    method: "POST",
    headers: {
      "user-agent": "unit-test",
      "cf-ipcountry": "US",
    },
  });
  const res = await handleFormSubmission({
    env,
    request,
    formType: "claim",
    data: {
      contact_name: "Nick",
      email: "nick@example.com",
      business_name: "Northern Builds",
      trade: "Building Contractors",
    },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(typeof body.id, "number");
  assert.equal(db.rows.length, 1);
  ok("handleFormSubmission succeeds when D1 works (no Resend key)");
}

{
  const res = await handleFormSubmission({
    env: {},
    request: new Request("https://example.com/api/claim", { method: "POST" }),
    formType: "claim",
    data: { contact_name: "X", email: "x@example.com", business_name: "Y", trade: "Z" },
  });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.ok, false);
  ok("handleFormSubmission returns error when DB missing (no fake success)");
}

{
  // Broken D1
  const badDb = {
    prepare() {
      return {
        bind() {
          return this;
        },
        async first() {
          throw new Error("boom");
        },
      };
    },
  };
  const res = await handleFormSubmission({
    env: { DB: badDb },
    request: new Request("https://example.com/api/claim", { method: "POST" }),
    formType: "claim",
    data: { contact_name: "X", email: "x@example.com", business_name: "Y", trade: "Z" },
  });
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.ok, false);
  ok("handleFormSubmission returns error when D1 insert throws");
}

// --- admin basic auth ---
{
  const { checkBasicAuth, onRequest } = await import("../functions/admin.js");
  assert.equal(checkBasicAuth("Basic " + btoa("admin:secret"), "secret"), true);
  assert.equal(checkBasicAuth("Basic " + btoa("admin:wrong"), "secret"), false);
  assert.equal(checkBasicAuth("", "secret"), false);
  ok("admin checkBasicAuth accepts matching password only");

  const denied = await onRequest({
    request: new Request("https://example.com/admin"),
    env: {},
  });
  assert.equal(denied.status, 503);
  assert.equal(denied.headers.get("cache-control")?.includes("no-store"), true);
  assert.equal(denied.headers.get("x-robots-tag")?.includes("noindex"), true);
  ok("admin denies when ADMIN_PASSWORD unset (503, no-store, noindex)");

  const unauth = await onRequest({
    request: new Request("https://example.com/admin"),
    env: { ADMIN_PASSWORD: "secret" },
  });
  assert.equal(unauth.status, 401);
  assert.ok(unauth.headers.get("www-authenticate"));
  ok("admin returns 401 when password set but auth missing");

  const db = mockDb([
    {
      id: 1,
      created_at: "2026-12-15T12:00:00.000Z",
      form_type: "claim",
      business_slug: "acme",
      business_id: null,
      submitter_name: "Ada",
      submitter_email: "ada@example.com",
      submitter_phone: null,
      user_agent: "test",
      ip_country: "US",
      raw_payload: JSON.stringify({ business_name: "Acme" }),
    },
  ]);
  const okAdmin = await onRequest({
    request: new Request("https://example.com/admin", {
      headers: { Authorization: "Basic " + btoa("nick:secret") },
    }),
    env: { ADMIN_PASSWORD: "secret", DB: db },
  });
  assert.equal(okAdmin.status, 200);
  const page = await okAdmin.text();
  assert.match(page, /Ada/);
  assert.match(page, /noindex/);
  assert.equal(okAdmin.headers.get("cache-control")?.includes("no-store"), true);
  ok("admin lists submissions when auth + DB ok");
}

console.log(`\n${passed} checks passed`);
