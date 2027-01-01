import { hashPassword, passwordIssue, PASSWORD_ITERS, randomSalt, verifyPassword } from "./password.ts";
import { issueSession, sessionResponse } from "./session.ts";
import { b64url, CHALLENGE_TTL_MS, ipAllowed, json, randomId, sha256hex, USERNAME_RE } from "./util.ts";

export interface UserAuthRow {
	id: string;
	username: string;
	password_hash: string | null;
	password_salt: string | null;
	password_iters: number | null;
	totp_secret: string | null;
	totp_enabled: number;
}

const DUMMY_SALT = new Uint8Array(16).fill(7);

export async function handleRegister(req: Request, db: D1Database): Promise<Response> {
	const ip = req.headers.get("cf-connecting-ip") ?? "local";
	if (!(await ipAllowed(db, await sha256hex(ip), 20))) {
		return json({ error: "尝试过多 请稍后再试" }, 429);
	}
	let body: { username?: string; password?: string };
	try {
		body = (await req.json()) as { username?: string; password?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const username = (body.username ?? "").trim();
	const password = body.password ?? "";
	if (!USERNAME_RE.test(username)) {
		return json({ error: "用户名需为 3-32 位字母、数字、点、连字符或下划线" }, 400);
	}
	const pwErr = passwordIssue(password);
	if (pwErr) return json({ error: pwErr }, 400);
	const existing = await db
		.prepare("SELECT id FROM users WHERE username_lower = ?")
		.bind(username.toLowerCase())
		.first();
	if (existing) return json({ error: "用户名已被占用" }, 409);
	const salt = randomSalt();
	const hash = await hashPassword(password, salt);
	const id = randomId(16);
	try {
		await db
			.prepare(
				`INSERT INTO users (id, username, username_lower, created_at, password_hash, password_salt, password_iters, totp_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
			)
			.bind(id, username, username.toLowerCase(), Date.now(), hash, b64url(salt), PASSWORD_ITERS)
			.run();
	} catch {
		return json({ error: "用户名已被占用" }, 409);
	}
	const token = await issueSession(db, id, req);
	return sessionResponse({ id, username }, token, req);
}

export async function handleLogin(req: Request, db: D1Database): Promise<Response> {
	const ip = req.headers.get("cf-connecting-ip") ?? "local";
	if (!(await ipAllowed(db, await sha256hex(ip), 30))) {
		return json({ error: "尝试过多 请稍后再试" }, 429);
	}
	let body: { username?: string; password?: string };
	try {
		body = (await req.json()) as { username?: string; password?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const username = (body.username ?? "").trim();
	const password = body.password ?? "";
	const user = await db
		.prepare(
			`SELECT id, username, password_hash, password_salt, password_iters, totp_secret, totp_enabled
       FROM users WHERE username_lower = ?`,
		)
		.bind(username.toLowerCase())
		.first<UserAuthRow>();
	if (!user || !user.password_hash || !user.password_salt) {
		await hashPassword(password || "x", DUMMY_SALT);
		if (user && !user.password_hash) {
			const keys = await db
				.prepare("SELECT COUNT(*) AS n FROM credentials WHERE user_id = ?")
				.bind(user.id)
				.first<{ n: number }>();
			if ((keys?.n ?? 0) > 0) {
				return json({ error: "此账号尚未设置密码", passkeyLogin: true }, 401);
			}
		}
		return json({ error: "用户名或密码不正确" }, 401);
	}
	const ok = await verifyPassword(password, user.password_salt, user.password_hash, user.password_iters || PASSWORD_ITERS);
	if (!ok) return json({ error: "用户名或密码不正确" }, 401);
	return finishAfterPassword(db, req, user);
}

export async function finishAfterPassword(db: D1Database, req: Request, user: UserAuthRow): Promise<Response> {
	const passkeys = await db
		.prepare("SELECT COUNT(*) AS n FROM credentials WHERE user_id = ?")
		.bind(user.id)
		.first<{ n: number }>();
	const methods: string[] = [];
	if (user.totp_enabled === 1 && user.totp_secret) methods.push("totp");
	if ((passkeys?.n ?? 0) > 0) methods.push("passkey");
	if (methods.length === 0) {
		const token = await issueSession(db, user.id, req);
		return sessionResponse({ id: user.id, username: user.username }, token, req);
	}
	const ticket = randomId(24);
	await db
		.prepare("INSERT INTO challenges (id, challenge, kind, user_id, username, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
		.bind(ticket, "mfa", "mfa", user.id, user.username, Date.now() + CHALLENGE_TTL_MS)
		.run();
	return json({ mfa: true, ticket, methods });
}

export async function loadMfaUser(db: D1Database, ticket: string): Promise<UserAuthRow | null> {
	const peek = await peekMfaTicket(db, ticket);
	if (!peek) return null;
	return db
		.prepare(
			`SELECT id, username, password_hash, password_salt, password_iters, totp_secret, totp_enabled
       FROM users WHERE id = ?`,
		)
		.bind(peek.userId)
		.first<UserAuthRow>();
}

export async function consumeMfaTicket(db: D1Database, ticket: string): Promise<void> {
	await db.prepare("DELETE FROM challenges WHERE id = ? AND kind = ?").bind(ticket, "mfa").run();
}

export async function peekMfaTicket(db: D1Database, ticket: string): Promise<{ userId: string; username: string } | null> {
	const row = await db
		.prepare("SELECT user_id, username, expires_at FROM challenges WHERE id = ? AND kind = ?")
		.bind(ticket, "mfa")
		.first<{ user_id: string | null; username: string | null; expires_at: number }>();
	if (!row || !row.user_id || row.expires_at < Date.now()) return null;
	return { userId: row.user_id, username: row.username || "" };
}

export async function handleChangePassword(req: Request, db: D1Database, userId: string): Promise<Response> {
	let body: { current?: string; next?: string };
	try {
		body = (await req.json()) as { current?: string; next?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const user = await db
		.prepare("SELECT password_hash, password_salt, password_iters FROM users WHERE id = ?")
		.bind(userId)
		.first<{ password_hash: string | null; password_salt: string | null; password_iters: number | null }>();
	if (!user) return json({ error: "账号不存在" }, 400);
	if (user.password_hash && user.password_salt) {
		const ok = await verifyPassword(
			body.current ?? "",
			user.password_salt,
			user.password_hash,
			user.password_iters || PASSWORD_ITERS,
		);
		if (!ok) return json({ error: "当前密码不正确" }, 401);
	}
	const pwErr = passwordIssue(body.next ?? "");
	if (pwErr) return json({ error: pwErr }, 400);
	const salt = randomSalt();
	const hash = await hashPassword(body.next ?? "", salt);
	await db
		.prepare("UPDATE users SET password_hash = ?, password_salt = ?, password_iters = ? WHERE id = ?")
		.bind(hash, b64url(salt), PASSWORD_ITERS, userId)
		.run();
	return json({ ok: true });
}
