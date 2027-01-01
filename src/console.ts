import { fail, ok, readJson } from "./http.ts";
import { parseProfile } from "./profile.ts";
import { authFromRequest } from "./session.ts";
import { clearCookieHeader } from "./util.ts";

interface PasskeyRow {
	id: string;
	name: string | null;
	backed_up: number;
	created_at: number;
	last_used_at: number | null;
}

interface SessionRow {
	id: string;
	created_at: number;
	expires_at: number;
	user_agent: string | null;
}

interface ClientRow {
	id: string;
	name: string;
	first_party: number;
}

interface GrantRow {
	client_id: string;
	name: string;
	first_party: number;
	scope: string;
	created_at: number | null;
	expires_at: number;
}

export async function handleConsole(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const now = Date.now();
	const [profile, passkeys, sessions, clients, grants, profileRow] = await Promise.all([
		db
			.prepare("SELECT id, username, created_at, password_hash, totp_enabled FROM users WHERE id = ?")
			.bind(auth.user.id)
			.first<{
				id: string;
				username: string;
				created_at: number;
				password_hash: string | null;
				totp_enabled: number;
			}>(),
		db
			.prepare(
				"SELECT id, name, backed_up, created_at, last_used_at FROM credentials WHERE user_id = ? ORDER BY created_at DESC",
			)
			.bind(auth.user.id)
			.all<PasskeyRow>(),
		db
			.prepare(
				"SELECT id, created_at, expires_at, user_agent FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC",
			)
			.bind(auth.user.id, now)
			.all<SessionRow>(),
		db
			.prepare("SELECT id, name, first_party FROM oauth_clients WHERE first_party = 1 ORDER BY name")
			.all<ClientRow>(),
		db
			.prepare(
				`SELECT c.id AS client_id, c.name, c.first_party, MAX(g.scope) AS scope,
				        MAX(g.created_at) AS created_at, MAX(g.expires_at) AS expires_at
				 FROM oauth_refresh g
				 JOIN oauth_clients c ON c.id = g.client_id
				 WHERE g.user_id = ? AND g.expires_at > ?
				 GROUP BY c.id`,
			)
			.bind(auth.user.id, now)
			.all<GrantRow>(),
		db.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(auth.user.id).first<{ data: string }>(),
	]);
	if (!profile) return fail("account_not_found");
	const grantByClient = new Map(grants.results.map((g) => [g.client_id, g]));
	const clientsById = new Map<string, ClientRow>();
	for (const c of clients.results) clientsById.set(c.id, c);
	for (const g of grants.results) {
		if (!clientsById.has(g.client_id)) {
			clientsById.set(g.client_id, { id: g.client_id, name: g.name, first_party: g.first_party });
		}
	}
	return ok({
		user: {
			id: profile.id,
			username: profile.username,
			createdAt: profile.created_at,
			hasPassword: Boolean(profile.password_hash),
			totpEnabled: profile.totp_enabled === 1,
			profile: parseProfile(profileRow?.data),
		},
		currentSessionId: auth.sessionId,
		passkeys: passkeys.results.map((p) => ({
			id: p.id,
			name: p.name || "通行密钥",
			backedUp: p.backed_up === 1,
			createdAt: p.created_at,
			lastUsedAt: p.last_used_at,
		})),
		sessions: sessions.results.map((s) => ({
			id: s.id,
			createdAt: s.created_at,
			expiresAt: s.expires_at,
			current: s.id === auth.sessionId,
			device: deviceFromUa(s.user_agent),
		})),
		apps: [...clientsById.values()].map((c) => {
			const grant = grantByClient.get(c.id);
			return {
				id: c.id,
				name: c.name,
				firstParty: c.first_party === 1,
				connected: Boolean(grant),
				scope: grant?.scope ?? "openid profile",
				connectedAt: grant?.created_at || null,
				expiresAt: grant?.expires_at ?? null,
			};
		}),
	});
}

export async function handleRenamePasskey(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const body = await readJson<{ name?: string }>(req);
	if (!body) return fail("invalid_request");
	const name = (body.name ?? "").trim();
	if (name.length < 1 || name.length > 40) return fail("name_invalid");
	const row = await db
		.prepare("SELECT id FROM credentials WHERE id = ? AND user_id = ?")
		.bind(id, auth.user.id)
		.first();
	if (!row) return fail("passkey_invalid");
	await db.prepare("UPDATE credentials SET name = ? WHERE id = ?").bind(name, id).run();
	return ok({ passkey: { id, name } });
}

export async function handleDeletePasskey(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const row = await db
		.prepare("SELECT id FROM credentials WHERE id = ? AND user_id = ?")
		.bind(id, auth.user.id)
		.first();
	if (!row) return fail("passkey_invalid");
	await db.prepare("DELETE FROM credentials WHERE id = ?").bind(id).run();
	return ok({ ok: true });
}

export async function handleDeleteSession(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const row = await db
		.prepare("SELECT id FROM sessions WHERE id = ? AND user_id = ?")
		.bind(id, auth.user.id)
		.first();
	if (!row) return fail("session_not_found");
	await db.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
	if (id === auth.sessionId) {
		return ok({ signedOut: true }, 200, { "Set-Cookie": clearCookieHeader(req.url) });
	}
	return ok({ signedOut: false });
}

export async function handleRevokeOtherSessions(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	await db
		.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?")
		.bind(auth.user.id, auth.sessionId)
		.run();
	return ok({ ok: true });
}

export async function handleRevokeApp(req: Request, db: D1Database, clientId: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	await db
		.prepare("DELETE FROM oauth_refresh WHERE user_id = ? AND client_id = ?")
		.bind(auth.user.id, clientId)
		.run();
	return ok({ ok: true });
}

function deviceFromUa(ua: string | null): string {
	if (!ua) return "未知";
	if (/iPhone/.test(ua)) return "iPhone";
	if (/iPad/.test(ua)) return "iPad";
	if (/Android/.test(ua)) return "Android";
	if (/Macintosh|Mac OS/.test(ua)) return "Mac";
	if (/Windows/.test(ua)) return "Windows";
	if (/Linux/.test(ua)) return "Linux";
	return "未知";
}
