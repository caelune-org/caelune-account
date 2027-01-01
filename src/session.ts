import {
	COOKIE,
	SESSION_TTL_MS,
	cookieHeader,
	getCookie,
	json,
	randomId,
	sha256hex,
} from "./util.ts";

export interface UserRow {
	id: string;
	username: string;
}

export async function issueSession(db: D1Database, userId: string, req?: Request): Promise<string> {
	const token = randomId(32);
	const now = Date.now();
	const ua = req?.headers.get("User-Agent")?.slice(0, 240) ?? null;
	await db
		.prepare("INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)")
		.bind(await sha256hex(token), userId, now, now + SESSION_TTL_MS, ua)
		.run();
	return token;
}

export async function userFromRequest(db: D1Database, req: Request): Promise<UserRow | null> {
	const auth = await authFromRequest(db, req);
	return auth?.user ?? null;
}

export async function authFromRequest(
	db: D1Database,
	req: Request,
): Promise<{ user: UserRow; sessionId: string } | null> {
	const token = getCookie(req, COOKIE);
	if (!token) return null;
	const sessionId = await sha256hex(token);
	const now = Date.now();
	const row = await db
		.prepare(
			`SELECT u.id, u.username, s.expires_at AS sess_exp FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
		)
		.bind(sessionId)
		.first<UserRow & { sess_exp: number }>();
	if (!row) return null;
	if (row.sess_exp < now) {
		await db.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
		return null;
	}
	if (row.sess_exp - now < SESSION_TTL_MS / 2) {
		await db
			.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?")
			.bind(now + SESSION_TTL_MS, sessionId)
			.run();
	}
	return { user: { id: row.id, username: row.username }, sessionId };
}

export function sessionResponse(user: UserRow, token: string, req: Request): Response {
	return json(
		{ status: "authenticated" as const, user },
		200,
		{ "Set-Cookie": cookieHeader(token, Math.floor(SESSION_TTL_MS / 1000), req.url) },
	);
}
