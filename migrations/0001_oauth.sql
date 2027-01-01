-- OAuth clients and grants. Users/passkeys/sessions already live in this D1
-- (caelune 0001_auth.sql). Account is the only writer for identity rows.

CREATE TABLE IF NOT EXISTS oauth_clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,
  first_party INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_codes (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  scope TEXT NOT NULL,
  nonce TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_codes_exp ON oauth_codes(expires_at);

CREATE TABLE IF NOT EXISTS oauth_refresh (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_refresh_user ON oauth_refresh(user_id);

INSERT OR IGNORE INTO oauth_clients (id, name, redirect_uris, first_party, created_at) VALUES
  (
    'caelune',
    'Caelune',
    '["https://caelune.org/auth/callback"]',
    1,
    0
  ),
  (
    'caelune-mail',
    'Caelune Mail',
    '["https://mail.caelune.org/auth/callback"]',
    1,
    0
  );
