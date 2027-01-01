let ready = false;

export async function ensureSchema(db: D1Database): Promise<void> {
	if (ready) return;
	await db.batch([
		db.prepare(`
			CREATE TABLE IF NOT EXISTS users (
				id TEXT PRIMARY KEY,
				username TEXT NOT NULL,
				username_lower TEXT NOT NULL UNIQUE,
				created_at INTEGER NOT NULL
			)
		`),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS credentials (
				id TEXT PRIMARY KEY,
				user_id TEXT NOT NULL,
				public_key TEXT NOT NULL,
				counter INTEGER NOT NULL DEFAULT 0,
				transports TEXT,
				name TEXT,
				backed_up INTEGER NOT NULL DEFAULT 0,
				created_at INTEGER NOT NULL,
				last_used_at INTEGER
			)
		`),
		db.prepare("CREATE INDEX IF NOT EXISTS idx_credentials_user ON credentials(user_id)"),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS challenges (
				id TEXT PRIMARY KEY,
				challenge TEXT NOT NULL,
				kind TEXT NOT NULL,
				user_id TEXT,
				username TEXT,
				expires_at INTEGER NOT NULL
			)
		`),
		db.prepare("CREATE INDEX IF NOT EXISTS idx_challenges_exp ON challenges(expires_at)"),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS sessions (
				id TEXT PRIMARY KEY,
				user_id TEXT NOT NULL,
				created_at INTEGER NOT NULL,
				expires_at INTEGER NOT NULL
			)
		`),
		db.prepare("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)"),
		db.prepare("CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at)"),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS oauth_clients (
				id TEXT PRIMARY KEY,
				name TEXT NOT NULL,
				redirect_uris TEXT NOT NULL,
				first_party INTEGER NOT NULL DEFAULT 0,
				created_at INTEGER NOT NULL
			)
		`),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS oauth_codes (
				id TEXT PRIMARY KEY,
				client_id TEXT NOT NULL,
				user_id TEXT NOT NULL,
				redirect_uri TEXT NOT NULL,
				code_challenge TEXT NOT NULL,
				scope TEXT NOT NULL,
				nonce TEXT,
				expires_at INTEGER NOT NULL
			)
		`),
		db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_codes_exp ON oauth_codes(expires_at)`),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS oauth_refresh (
				id TEXT PRIMARY KEY,
				client_id TEXT NOT NULL,
				user_id TEXT NOT NULL,
				scope TEXT NOT NULL,
				expires_at INTEGER NOT NULL
			)
		`),
		db.prepare(`CREATE INDEX IF NOT EXISTS idx_oauth_refresh_user ON oauth_refresh(user_id)`),
		db.prepare(
			`INSERT OR IGNORE INTO oauth_clients (id, name, redirect_uris, first_party, created_at) VALUES (?, ?, ?, 1, 0)`,
		).bind(
			"caelune-mail",
			"Caelune Mail",
			'["https://mail.caelune.org/","https://mail.caelune.org/auth/callback"]',
		),
		db.prepare(`
			CREATE TABLE IF NOT EXISTS ip_rate (
				ip TEXT NOT NULL,
				minute INTEGER NOT NULL,
				requests INTEGER NOT NULL,
				PRIMARY KEY (ip, minute)
			)
		`),
	]);
	await addColumn(db, "ALTER TABLE sessions ADD COLUMN user_agent TEXT");
	await addColumn(db, "ALTER TABLE oauth_refresh ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0");
	await addColumn(db, "ALTER TABLE oauth_clients ADD COLUMN owner_id TEXT");
	await db.prepare("CREATE INDEX IF NOT EXISTS idx_oauth_clients_owner ON oauth_clients(owner_id)").run();
	await addColumn(db, "ALTER TABLE users ADD COLUMN password_hash TEXT");
	await addColumn(db, "ALTER TABLE users ADD COLUMN password_salt TEXT");
	await addColumn(db, "ALTER TABLE users ADD COLUMN password_iters INTEGER");
	await addColumn(db, "ALTER TABLE users ADD COLUMN totp_secret TEXT");
	await addColumn(db, "ALTER TABLE users ADD COLUMN totp_pending TEXT");
	await addColumn(db, "ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0");
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS recovery_codes (
				id TEXT PRIMARY KEY,
				user_id TEXT NOT NULL,
				code_hash TEXT NOT NULL,
				used_at INTEGER
			)`,
		)
		.run();
	await db.prepare("CREATE INDEX IF NOT EXISTS idx_recovery_user ON recovery_codes(user_id)").run();
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS profiles (
				user_id TEXT PRIMARY KEY,
				data TEXT NOT NULL,
				updated_at INTEGER NOT NULL
			)`,
		)
		.run();
	await db
		.prepare("UPDATE oauth_clients SET redirect_uris = ? WHERE id = ?")
		.bind('["https://mail.caelune.org/","https://mail.caelune.org/auth/callback"]', "caelune-mail")
		.run();
	ready = true;
}

async function addColumn(db: D1Database, sql: string): Promise<void> {
	try {
		await db.prepare(sql).run();
	} catch {
		/* column already exists */
	}
}
