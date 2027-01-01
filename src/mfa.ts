import { consumeMfaTicket, loadMfaUser, peekMfaTicket } from "./auth-password.ts";
import { timingEqual } from "./password.ts";
import { openSecret } from "./secret-box.ts";
import { issueSession, sessionResponse } from "./session.ts";
import { totpMatches } from "./totp.ts";
import { json, sha256hex } from "./util.ts";

export async function handleMfaTotp(req: Request, db: D1Database, vaultKey: string): Promise<Response> {
	let body: { ticket?: string; code?: string };
	try {
		body = (await req.json()) as { ticket?: string; code?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const user = await loadMfaUser(db, body.ticket ?? "");
	if (!user) return json({ error: "验证已过期 请重新登录" }, 400);
	if (user.totp_enabled !== 1 || !user.totp_secret) return json({ error: "未开启动态口令" }, 400);
	const secret = await openSecret(vaultKey, user.totp_secret);
	if (!secret || !(await totpMatches(secret, body.code ?? ""))) {
		return json({ error: "动态口令不正确" }, 401);
	}
	await consumeMfaTicket(db, body.ticket ?? "");
	const token = await issueSession(db, user.id, req);
	return sessionResponse({ id: user.id, username: user.username }, token, req);
}

export async function handleMfaRecovery(req: Request, db: D1Database): Promise<Response> {
	let body: { ticket?: string; code?: string };
	try {
		body = (await req.json()) as { ticket?: string; code?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const user = await loadMfaUser(db, body.ticket ?? "");
	if (!user) return json({ error: "验证已过期 请重新登录" }, 400);
	const normalized = (body.code ?? "").trim().toLowerCase().replace(/\s/g, "");
	const rows = await db
		.prepare("SELECT id, code_hash FROM recovery_codes WHERE user_id = ? AND used_at IS NULL")
		.bind(user.id)
		.all<{ id: string; code_hash: string }>();
	const digest = await sha256hex(normalized);
	const match = rows.results.find((r) => timingEqual(r.code_hash, digest));
	if (!match) return json({ error: "恢复码不正确" }, 401);
	await consumeMfaTicket(db, body.ticket ?? "");
	await db.prepare("UPDATE recovery_codes SET used_at = ? WHERE id = ?").bind(Date.now(), match.id).run();
	const token = await issueSession(db, user.id, req);
	return sessionResponse({ id: user.id, username: user.username }, token, req);
}

export { peekMfaTicket };
