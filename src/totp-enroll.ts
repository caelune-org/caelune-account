import { authFromRequest } from "./session.ts";
import { openSecret, sealSecret } from "./secret-box.ts";
import { otpauthUri, randomTotpSecret, totpMatches } from "./totp.ts";
import { json, randomId, sha256hex } from "./util.ts";
import { verifyPassword, PASSWORD_ITERS } from "./password.ts";

function recoveryPlain(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(4));
	const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
	return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

async function issueRecoveryCodes(db: D1Database, userId: string): Promise<string[]> {
	await db.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(userId).run();
	const codes: string[] = [];
	const stmts = [];
	for (let i = 0; i < 8; i++) {
		const code = recoveryPlain();
		codes.push(code);
		stmts.push(
			db
				.prepare("INSERT INTO recovery_codes (id, user_id, code_hash, used_at) VALUES (?, ?, ?, NULL)")
				.bind(randomId(12), userId, await sha256hex(code.replace(/-/g, ""))),
		);
	}
	await db.batch(stmts);
	return codes;
}

export async function handleTotpBegin(req: Request, db: D1Database, vaultKey: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	const row = await db
		.prepare("SELECT totp_enabled FROM users WHERE id = ?")
		.bind(auth.user.id)
		.first<{ totp_enabled: number }>();
	if (row?.totp_enabled === 1) return json({ error: "已经开启动态口令" }, 409);
	const secret = randomTotpSecret();
	const pending = await sealSecret(vaultKey, secret);
	await db.prepare("UPDATE users SET totp_pending = ? WHERE id = ?").bind(pending, auth.user.id).run();
	const otpauth = otpauthUri(auth.user.username, secret);
	return json({
		secret,
		otpauth,
		authUrl: `https://auth.caelune.org/?otpauth=${encodeURIComponent(otpauth)}`,
	});
}

export async function handleTotpConfirm(req: Request, db: D1Database, vaultKey: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	let body: { code?: string };
	try {
		body = (await req.json()) as { code?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const row = await db
		.prepare("SELECT totp_pending, totp_enabled FROM users WHERE id = ?")
		.bind(auth.user.id)
		.first<{ totp_pending: string | null; totp_enabled: number }>();
	if (!row?.totp_pending) return json({ error: "请先添加动态口令" }, 400);
	if (row.totp_enabled === 1) return json({ error: "已经开启动态口令" }, 409);
	const secret = await openSecret(vaultKey, row.totp_pending);
	if (!secret || !(await totpMatches(secret, body.code ?? ""))) {
		return json({ error: "动态口令不正确" }, 401);
	}
	const sealed = await sealSecret(vaultKey, secret);
	const codes = await issueRecoveryCodes(db, auth.user.id);
	await db
		.prepare("UPDATE users SET totp_secret = ?, totp_pending = NULL, totp_enabled = 1 WHERE id = ?")
		.bind(sealed, auth.user.id)
		.run();
	return json({ ok: true, recoveryCodes: codes });
}

export async function handleTotpDisable(req: Request, db: D1Database, vaultKey: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	let body: { password?: string; code?: string };
	try {
		body = (await req.json()) as { password?: string; code?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const user = await db
		.prepare("SELECT password_hash, password_salt, password_iters, totp_secret, totp_enabled FROM users WHERE id = ?")
		.bind(auth.user.id)
		.first<{
			password_hash: string | null;
			password_salt: string | null;
			password_iters: number | null;
			totp_secret: string | null;
			totp_enabled: number;
		}>();
	if (!user || user.totp_enabled !== 1) return json({ error: "未开启动态口令" }, 400);
	let allowed = false;
	if (body.code && user.totp_secret) {
		const secret = await openSecret(vaultKey, user.totp_secret);
		allowed = Boolean(secret && (await totpMatches(secret, body.code)));
	}
	if (!allowed && body.password && user.password_hash && user.password_salt) {
		allowed = await verifyPassword(
			body.password,
			user.password_salt,
			user.password_hash,
			user.password_iters || PASSWORD_ITERS,
		);
	}
	if (!allowed) return json({ error: "请输入当前密码或动态口令" }, 401);
	await db
		.prepare("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_enabled = 0 WHERE id = ?")
		.bind(auth.user.id)
		.run();
	await db.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(auth.user.id).run();
	return json({ ok: true });
}
