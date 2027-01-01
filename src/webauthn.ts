import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
	AuthenticationResponseJSON,
	RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { consumeMfaTicket, loadMfaUser, peekMfaTicket } from "./auth-password.ts";
import { authFromRequest, issueSession, sessionResponse } from "./session.ts";
import type { UserRow } from "./session.ts";
import {
	CHALLENGE_TTL_MS,
	RP_ID,
	RP_NAME,
	USERNAME_RE,
	b64ToU8,
	enc,
	ipAllowed,
	json,
	passkeyNameFromUa,
	randomId,
	sha256hex,
	u8ToB64,
} from "./util.ts";

interface CredentialRow {
	id: string;
	user_id: string;
	public_key: string;
	counter: number;
	transports: string | null;
	name: string | null;
	backed_up: number;
}

interface ChallengeRow {
	id: string;
	challenge: string;
	kind: "register" | "login" | "add" | "mfa-webauthn";
	user_id: string | null;
	username: string | null;
	expires_at: number;
}

async function takeChallenge(db: D1Database, id: string): Promise<ChallengeRow | null> {
	const row = await db.prepare("SELECT * FROM challenges WHERE id = ?").bind(id).first<ChallengeRow>();
	if (!row) return null;
	await db.prepare("DELETE FROM challenges WHERE id = ?").bind(id).run();
	if (row.expires_at < Date.now()) return null;
	return row;
}

export async function handleBegin(req: Request, db: D1Database): Promise<Response> {
	const ip = req.headers.get("cf-connecting-ip") ?? "local";
	if (!(await ipAllowed(db, await sha256hex(ip), 30))) {
		return json({ error: "尝试过多 请稍后再试" }, 429);
	}
	let body: { username?: string };
	try {
		body = (await req.json()) as { username?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const username = (body.username ?? "").trim();
	if (!USERNAME_RE.test(username)) {
		return json({ error: "用户名需为 3-32 位字母、数字、点、连字符或下划线" }, 400);
	}
	const now = Date.now();
	await db.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now).run();
	const challengeId = randomId(24);
	const existing = await db
		.prepare("SELECT id, username FROM users WHERE username_lower = ?")
		.bind(username.toLowerCase())
		.first<UserRow>();

	if (!existing) return json({ error: "用户名或密码不正确" }, 401);
	const authRow = await db
		.prepare("SELECT password_hash FROM users WHERE id = ?")
		.bind(existing.id)
		.first<{ password_hash: string | null }>();
	if (authRow?.password_hash) {
		return json({ error: "请使用用户名和密码登录" }, 400);
	}
	const creds = await db
		.prepare("SELECT id, transports FROM credentials WHERE user_id = ?")
		.bind(existing.id)
		.all<{ id: string; transports: string | null }>();
	if (creds.results.length === 0) {
		return json({ error: "此账号没有通行密钥" }, 409);
	}
	const options = await generateAuthenticationOptions({
		rpID: RP_ID,
		allowCredentials: creds.results.map((r) => ({
			id: r.id,
			transports: r.transports ? (JSON.parse(r.transports) as string[]) : undefined,
		})),
		userVerification: "preferred",
	});
	await db
		.prepare("INSERT INTO challenges (id, challenge, kind, user_id, expires_at) VALUES (?, ?, ?, ?, ?)")
		.bind(challengeId, options.challenge, "login", existing.id, now + CHALLENGE_TTL_MS)
		.run();
	return json({ flow: "login", challengeId, options });
}

export async function handleMfaPasskeyBegin(req: Request, db: D1Database): Promise<Response> {
	let body: { ticket?: string };
	try {
		body = (await req.json()) as { ticket?: string };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	const peek = await peekMfaTicket(db, body.ticket ?? "");
	if (!peek) return json({ error: "验证已过期 请重新登录" }, 400);
	const creds = await db
		.prepare("SELECT id, transports FROM credentials WHERE user_id = ?")
		.bind(peek.userId)
		.all<{ id: string; transports: string | null }>();
	if (creds.results.length === 0) return json({ error: "没有可用的通行密钥" }, 400);
	const options = await generateAuthenticationOptions({
		rpID: RP_ID,
		allowCredentials: creds.results.map((r) => ({
			id: r.id,
			transports: r.transports ? (JSON.parse(r.transports) as string[]) : undefined,
		})),
		userVerification: "required",
	});
	const challengeId = randomId(24);
	await db
		.prepare("INSERT INTO challenges (id, challenge, kind, user_id, username, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
		.bind(challengeId, options.challenge, "mfa-webauthn", peek.userId, body.ticket, Date.now() + CHALLENGE_TTL_MS)
		.run();
	return json({ challengeId, options });
}

export async function handleMfaPasskeyFinish(req: Request, db: D1Database): Promise<Response> {
	let body: { ticket?: string; challengeId?: string; response?: unknown };
	try {
		body = (await req.json()) as { ticket?: string; challengeId?: string; response?: unknown };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	if (!body.challengeId || !body.response || !body.ticket) {
		return json({ error: "缺少验证信息" }, 400);
	}
	const challenge = await takeChallenge(db, body.challengeId);
	if (!challenge || challenge.kind !== "mfa-webauthn" || challenge.username !== body.ticket) {
		return json({ error: "验证已过期 请重试" }, 400);
	}
	const user = await loadMfaUser(db, body.ticket);
	if (!user || user.id !== challenge.user_id) return json({ error: "验证已过期 请重新登录" }, 400);
	const response = body.response as AuthenticationResponseJSON;
	const credRow = await db
		.prepare("SELECT * FROM credentials WHERE id = ? AND user_id = ?")
		.bind(response.id, user.id)
		.first<CredentialRow>();
	if (!credRow) return json({ error: "未知通行密钥" }, 400);
	const origin = req.headers.get("Origin") || new URL(req.url).origin;
	let verification;
	try {
		verification = await verifyAuthenticationResponse({
			response,
			expectedChallenge: challenge.challenge,
			expectedOrigin: origin,
			expectedRPID: RP_ID,
			credential: {
				id: credRow.id,
				publicKey: b64ToU8(credRow.public_key) as Uint8Array<ArrayBuffer>,
				counter: credRow.counter,
				transports: credRow.transports ? (JSON.parse(credRow.transports) as string[]) : undefined,
			},
		});
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : "通行密钥验证失败" }, 400);
	}
	if (!verification.verified) return json({ error: "通行密钥验证失败" }, 400);
	await consumeMfaTicket(db, body.ticket);
	await db
		.prepare("UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?")
		.bind(verification.authenticationInfo.newCounter, Date.now(), credRow.id)
		.run();
	const token = await issueSession(db, user.id, req);
	return sessionResponse({ id: user.id, username: user.username }, token, req);
}

export async function handleFinish(req: Request, db: D1Database): Promise<Response> {
	let body: { challengeId?: string; response?: unknown };
	try {
		body = (await req.json()) as { challengeId?: string; response?: unknown };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	if (!body.challengeId || !body.response) {
		return json({ error: "缺少 challengeId 或 response" }, 400);
	}
	const challenge = await takeChallenge(db, body.challengeId);
	if (!challenge || (challenge.kind !== "register" && challenge.kind !== "login")) {
		return json({ error: "验证已过期 请重试" }, 400);
	}
	const origin = req.headers.get("Origin") || new URL(req.url).origin;
	const now = Date.now();

	if (challenge.kind === "register") {
		let verification;
		try {
			verification = await verifyRegistrationResponse({
				response: body.response as RegistrationResponseJSON,
				expectedChallenge: challenge.challenge,
				expectedOrigin: origin,
				expectedRPID: RP_ID,
			});
		} catch (err) {
			return json({ error: err instanceof Error ? err.message : "通行密钥验证失败" }, 400);
		}
		const { verified, registrationInfo } = verification;
		if (!verified || !registrationInfo || !challenge.user_id || !challenge.username) {
			return json({ error: "通行密钥验证失败" }, 400);
		}
		const { credential, credentialBackedUp } = registrationInfo;
		try {
			await db.batch([
				db
					.prepare("INSERT INTO users (id, username, username_lower, created_at) VALUES (?, ?, ?, ?)")
					.bind(challenge.user_id, challenge.username, challenge.username.toLowerCase(), now),
				db
					.prepare(
						`INSERT INTO credentials (id, user_id, public_key, counter, transports, name, backed_up, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
					)
					.bind(
						credential.id,
						challenge.user_id,
						u8ToB64(credential.publicKey),
						credential.counter,
						credential.transports ? JSON.stringify(credential.transports) : null,
						passkeyNameFromUa(req.headers.get("User-Agent") ?? undefined),
						credentialBackedUp ? 1 : 0,
						now,
					),
			]);
		} catch {
			return json({ error: "用户名刚刚被占用" }, 409);
		}
		const token = await issueSession(db, challenge.user_id, req);
		return sessionResponse({ id: challenge.user_id, username: challenge.username }, token, req);
	}

	const response = body.response as AuthenticationResponseJSON;
	const credRow = await db
		.prepare("SELECT * FROM credentials WHERE id = ? AND user_id = ?")
		.bind(response.id, challenge.user_id)
		.first<CredentialRow>();
	if (!credRow || !challenge.user_id) {
		return json({ error: "未知通行密钥" }, 400);
	}
	let verification;
	try {
		verification = await verifyAuthenticationResponse({
			response,
			expectedChallenge: challenge.challenge,
			expectedOrigin: origin,
			expectedRPID: RP_ID,
			credential: {
				id: credRow.id,
				publicKey: b64ToU8(credRow.public_key) as Uint8Array<ArrayBuffer>,
				counter: credRow.counter,
				transports: credRow.transports ? (JSON.parse(credRow.transports) as string[]) : undefined,
			},
		});
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : "通行密钥验证失败" }, 400);
	}
	if (!verification.verified) return json({ error: "通行密钥验证失败" }, 400);
	await db
		.prepare("UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?")
		.bind(verification.authenticationInfo.newCounter, now, credRow.id)
		.run();
	const token = await issueSession(db, credRow.user_id, req);
	const user = await db
		.prepare("SELECT id, username FROM users WHERE id = ?")
		.bind(credRow.user_id)
		.first<UserRow>();
	if (!user) return json({ error: "账号不存在" }, 400);
	return sessionResponse(user, token, req);
}

export async function handleAddBegin(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	const now = Date.now();
	await db.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now).run();
	const existing = await db
		.prepare("SELECT id, transports FROM credentials WHERE user_id = ?")
		.bind(auth.user.id)
		.all<{ id: string; transports: string | null }>();
	const options = await generateRegistrationOptions({
		rpName: RP_NAME,
		rpID: RP_ID,
		userName: auth.user.username.toLowerCase(),
		userID: enc.encode(auth.user.id),
		userDisplayName: auth.user.username,
		attestationType: "none",
		excludeCredentials: existing.results.map((r) => ({
			id: r.id,
			transports: r.transports ? (JSON.parse(r.transports) as string[]) : undefined,
		})),
		authenticatorSelection: {
			residentKey: "preferred",
			userVerification: "preferred",
		},
	});
	const challengeId = randomId(24);
	await db
		.prepare(
			"INSERT INTO challenges (id, challenge, kind, user_id, username, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.bind(challengeId, options.challenge, "add", auth.user.id, auth.user.username, now + CHALLENGE_TTL_MS)
		.run();
	return json({ challengeId, options });
}

export async function handleAddFinish(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return json({ error: "未登录" }, 401);
	let body: { challengeId?: string; response?: unknown };
	try {
		body = (await req.json()) as { challengeId?: string; response?: unknown };
	} catch {
		return json({ error: "请求格式不正确" }, 400);
	}
	if (!body.challengeId || !body.response) {
		return json({ error: "缺少 challengeId 或 response" }, 400);
	}
	const challenge = await takeChallenge(db, body.challengeId);
	if (!challenge || challenge.kind !== "add" || challenge.user_id !== auth.user.id) {
		return json({ error: "验证已过期 请重试" }, 400);
	}
	const origin = req.headers.get("Origin") || new URL(req.url).origin;
	let verification;
	try {
		verification = await verifyRegistrationResponse({
			response: body.response as RegistrationResponseJSON,
			expectedChallenge: challenge.challenge,
			expectedOrigin: origin,
			expectedRPID: RP_ID,
		});
	} catch (err) {
		return json({ error: err instanceof Error ? err.message : "通行密钥验证失败" }, 400);
	}
	const { verified, registrationInfo } = verification;
	if (!verified || !registrationInfo) return json({ error: "通行密钥验证失败" }, 400);
	const { credential, credentialBackedUp } = registrationInfo;
	const now = Date.now();
	try {
		await db
			.prepare(
				`INSERT INTO credentials (id, user_id, public_key, counter, transports, name, backed_up, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				credential.id,
				auth.user.id,
				u8ToB64(credential.publicKey),
				credential.counter,
				credential.transports ? JSON.stringify(credential.transports) : null,
				passkeyNameFromUa(req.headers.get("User-Agent") ?? undefined),
				credentialBackedUp ? 1 : 0,
				now,
			)
			.run();
	} catch {
		return json({ error: "这把通行密钥已经登记过了" }, 409);
	}
	return json({
		ok: true,
		passkey: {
			id: credential.id,
			name: passkeyNameFromUa(req.headers.get("User-Agent") ?? undefined),
			backedUp: credentialBackedUp,
			createdAt: now,
			lastUsedAt: null as number | null,
		},
	});
}
