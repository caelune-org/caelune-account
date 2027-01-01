import { consumeMfaTicket, loadMfaUser, peekMfaTicket } from "./auth-password.ts";
import { timingEqual } from "./password.ts";
import { openSecret } from "./secret-box.ts";
import { issueSession, sessionResponse } from "./session.ts";
import { totpMatches } from "./totp.ts";
import { fail, readJson } from "./http.ts";
import { sha256hex } from "./util.ts";

export async function handleMfaTotp(req: Request, db: D1Database, vaultKey: string): Promise<Response> {
	const body = await readJson<{ ticket?: string; code?: string }>(req);
	if (!body) return fail("invalid_request");
	const user = await loadMfaUser(db, body.ticket ?? "");
	if (!user) return fail("mfa_expired");
	if (user.totp_enabled !== 1 || !user.totp_secret) return fail("totp_not_enabled");
	const secret = await openSecret(vaultKey, user.totp_secret);
	if (!secret || !(await totpMatches(secret, body.code ?? ""))) {
		return fail("totp_invalid");
	}
	await consumeMfaTicket(db, body.ticket ?? "");
	const token = await issueSession(db, user.id, req);
	return sessionResponse({ id: user.id, username: user.username }, token, req);
}

export async function handleMfaRecovery(req: Request, db: D1Database): Promise<Response> {
	const body = await readJson<{ ticket?: string; code?: string }>(req);
	if (!body) return fail("invalid_request");
	const user = await loadMfaUser(db, body.ticket ?? "");
	if (!user) return fail("mfa_expired");
	const normalized = (body.code ?? "").trim().toLowerCase().replace(/\s/g, "");
	const rows = await db
		.prepare("SELECT id, code_hash FROM recovery_codes WHERE user_id = ? AND used_at IS NULL")
		.bind(user.id)
		.all<{ id: string; code_hash: string }>();
	const digest = await sha256hex(normalized);
	const match = rows.results.find((r) => timingEqual(r.code_hash, digest));
	if (!match) return fail("recovery_invalid");
	await consumeMfaTicket(db, body.ticket ?? "");
	await db.prepare("UPDATE recovery_codes SET used_at = ? WHERE id = ?").bind(Date.now(), match.id).run();
	const token = await issueSession(db, user.id, req);
	return sessionResponse({ id: user.id, username: user.username }, token, req);
}

export { peekMfaTicket };
