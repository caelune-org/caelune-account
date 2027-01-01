import { authFromRequest } from "./session.ts";
import { clearCookieHeader, json } from "./util.ts";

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
	scope: string;
	created_at: number | null;
	expires_at: number;
}

export async function handleConsole(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	const now = Date.now();
	const [profile, passkeys, sessions, clients, grants] = await Promise.all([
		db
			.prepare("SELECT id, username, created_at FROM users WHERE id = ?")
			.bind(auth.user.id)
			.first<{ id: string; username: string; created_at: number }>(),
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
		db.prepare("SELECT id, name, first_party FROM oauth_clients ORDER BY name").all<ClientRow>(),
		db
			.prepare(
				`SELECT client_id, MAX(scope) AS scope, MAX(created_at) AS created_at, MAX(expires_at) AS expires_at
         FROM oauth_refresh WHERE user_id = ? AND expires_at > ? GROUP BY client_id`,
			)
			.bind(auth.user.id, now)
			.all<GrantRow>(),
	]);
	if (!profile) return json({ error: "账号不存在" }, 400);
	const grantByClient = new Map(grants.results.map((g) => [g.client_id, g]));
	return json({
		user: {
			id: profile.id,
			username: profile.username,
			createdAt: profile.created_at,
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
		apps: clients.results.map((c) => {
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
	if (!auth) return json({ error: "未登录" }, 401);
	let body: { name?: string };
	try {
		body = (await req.json()) as { name?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const name = (body.name ?? "").trim();
	if (name.length < 1 || name.length > 40) return json({ error: "名称需为 1 到 40 个字" }, 400);
	const row = await db
		.prepare("SELECT id FROM credentials WHERE id = ? AND user_id = ?")
		.bind(id, auth.user.id)
		.first();
	if (!row) return json({ error: "通行密钥不存在" }, 404);
	await db.prepare("UPDATE credentials SET name = ? WHERE id = ?").bind(name, id).run();
	return json({ ok: true, name });
}

export async function handleDeletePasskey(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	const count = await db
		.prepare("SELECT COUNT(*) AS n FROM credentials WHERE user_id = ?")
		.bind(auth.user.id)
		.first<{ n: number }>();
	if ((count?.n ?? 0) <= 1) return json({ error: "至少保留一把通行密钥" }, 409);
	const row = await db
		.prepare("SELECT id FROM credentials WHERE id = ? AND user_id = ?")
		.bind(id, auth.user.id)
		.first();
	if (!row) return json({ error: "通行密钥不存在" }, 404);
	await db.prepare("DELETE FROM credentials WHERE id = ?").bind(id).run();
	return json({ ok: true });
}

export async function handleDeleteSession(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	const row = await db
		.prepare("SELECT id FROM sessions WHERE id = ? AND user_id = ?")
		.bind(id, auth.user.id)
		.first();
	if (!row) return json({ error: "会话不存在" }, 404);
	await db.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
	if (id === auth.sessionId) {
		return json({ ok: true, signedOut: true }, 200, { "Set-Cookie": clearCookieHeader(req.url) });
	}
	return json({ ok: true, signedOut: false });
}

export async function handleRevokeOtherSessions(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	await db
		.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?")
		.bind(auth.user.id, auth.sessionId)
		.run();
	return json({ ok: true });
}

export async function handleRevokeApp(req: Request, db: D1Database, clientId: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	await db
		.prepare("DELETE FROM oauth_refresh WHERE user_id = ? AND client_id = ?")
		.bind(auth.user.id, clientId)
		.run();
	return json({ ok: true });
}

function deviceFromUa(ua: string | null): string {
	if (!ua) return "未知设备";
	if (/iPhone/.test(ua)) return "iPhone";
	if (/iPad/.test(ua)) return "iPad";
	if (/Android/.test(ua)) return "Android";
	if (/Macintosh|Mac OS/.test(ua)) return "Mac";
	if (/Windows/.test(ua)) return "Windows";
	if (/Linux/.test(ua)) return "Linux";
	return "浏览器";
}
