-- Form / claim submissions for Grand Traverse Builders.
-- Binding: env.DB (wrangler.toml [[d1_databases]] binding = "DB")
-- Idempotent: safe if the table/indexes were already created manually
-- (e.g. before wrangler recorded d1_migrations). All statements use IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  form_type TEXT NOT NULL,
  business_slug TEXT,
  business_id TEXT,
  submitter_name TEXT,
  submitter_email TEXT,
  submitter_phone TEXT,
  user_agent TEXT,
  ip_country TEXT,
  raw_payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_form_type ON submissions (form_type);
