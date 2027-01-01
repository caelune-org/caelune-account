import { fail, ok, readJson } from "./http.ts";
import { loadProfile, toUserinfo } from "./profile.ts";
import { signAccessToken, signIdToken, type JwtKeys } from "./jwt.ts";
import { userFromRequest, type UserRow } from "./session.ts";
import {
	CODE_TTL_MS,
	ISSUER,
	REFRESH_TTL_MS,
	json,
	randomId,
	sha256b64url,
	sha256hex,
} from "./util.ts";

interface ClientRow {
	id: string;
	name: string;
	redirect_uris: string;
	first_party: number;
}

interface CodeRow {
	id: string;
	client_id: string;
	user_id: string;
	redirect_uri: string;
	code_challenge: string;
	scope: string;
	nonce: string | null;
	expires_at: number;
}

function parseScope(raw: string | null): string {
	const allowed = new Set(["openid", "profile"]);
	const parts = (raw ?? "openid profile").split(/\s+/).filter((s) => allowed.has(s));
	if (!parts.includes("openid")) parts.unshift("openid");
	return [...new Set(parts)].join(" ");
}

async function loadClient(db: D1Database, id: string): Promise<ClientRow | null> {
	return db.prepare("SELECT * FROM oauth_clients WHERE id = ?").bind(id).first<ClientRow>();
}

function redirectAllowed(client: ClientRow, uri: string): boolean {
	try {
		const list = JSON.parse(client.redirect_uris) as unknown;
		return Array.isArray(list) && list.includes(uri);
	} catch {
		return false;
	}
}

function oauthRedirect(uri: string, params: Record<string, string>): Response {
	const u = new URL(uri);
	for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
	return Response.redirect(u.toString(), 302);
}

export async function handleAuthorize(req: Request, db: D1Database): Promise<Response> {
	const url = new URL(req.url);
	const clientId = url.searchParams.get("client_id") ?? "";
	const redirectUri = url.searchParams.get("redirect_uri") ?? "";
	const responseType = url.searchParams.get("response_type") ?? "";
	const state = url.searchParams.get("state") ?? "";
	const challenge = url.searchParams.get("code_challenge") ?? "";
	const method = url.searchParams.get("code_challenge_method") ?? "";
	const scope = parseScope(url.searchParams.get("scope"));
	const nonce = url.searchParams.get("nonce");

	const client = await loadClient(db, clientId);
	if (!client) return json({ error: "unknown_client" }, 400);
	if (!redirectAllowed(client, redirectUri)) return json({ error: "invalid_redirect_uri" }, 400);
	if (responseType !== "code") {
		return oauthRedirect(redirectUri, { error: "unsupported_response_type", state });
	}
	if (!challenge || method !== "S256") {
		return oauthRedirect(redirectUri, { error: "invalid_request", error_description: "PKCE S256 required", state });
	}

	const user = await userFromRequest(db, req);
	if (!user) {
		const next = new URL("/login", url.origin);
		next.searchParams.set("next", `${url.pathname}${url.search}`);
		return Response.redirect(next.toString(), 302);
	}

	if (client.first_party !== 1) {
		const grant = await db
			.prepare(
				"SELECT id FROM oauth_refresh WHERE user_id = ? AND client_id = ? AND expires_at > ?",
			)
			.bind(user.id, client.id, Date.now())
			.first();
		if (!grant) {
			const consent = new URL("/consent", url.origin);
			consent.search = url.search;
			return Response.redirect(consent.toString(), 302);
		}
	}

	return issueCodeAndRedirect(db, {
		client,
		user,
		redirectUri,
		challenge,
		scope,
		nonce,
		state,
	});
}

export async function handleClientLookup(req: Request, db: D1Database, id: string): Promise<Response> {
	if (!(await userFromRequest(db, req))) return fail("unauthenticated");
	const client = await loadClient(db, id);
	if (!client) return fail("client_not_found");
	return ok({ id: client.id, name: client.name });
}

export async function handleConsent(req: Request, db: D1Database): Promise<Response> {
	const user = await userFromRequest(db, req);
	if (!user) return fail("unauthenticated");
	const body = await readJson<{
		allow?: boolean;
		clientId?: string;
		redirectUri?: string;
		state?: string;
		codeChallenge?: string;
		scope?: string;
		nonce?: string | null;
	}>(req);
	if (!body) return fail("invalid_request");
	const clientId = body.clientId ?? "";
	const redirectUri = body.redirectUri ?? "";
	const state = body.state ?? "";
	const client = await loadClient(db, clientId);
	if (!client) return fail("client_not_found");
	if (!redirectAllowed(client, redirectUri)) return fail("redirect_invalid");
	if (!body.allow) {
		const u = new URL(redirectUri);
		u.searchParams.set("error", "access_denied");
		if (state) u.searchParams.set("state", state);
		return ok({ redirect: u.toString() });
	}
	const challenge = body.codeChallenge ?? "";
	if (!challenge) return fail("invalid_request");
	const issued = await issueCodeAndRedirect(db, {
		client,
		user,
		redirectUri,
		challenge,
		scope: parseScope(body.scope ?? null),
		nonce: body.nonce ?? null,
		state,
	});
	const redirect = issued.headers.get("Location");
	if (!redirect) return fail("failed");
	return ok({ redirect });
}

async function issueCodeAndRedirect(
	db: D1Database,
	input: {
		client: ClientRow;
		user: UserRow;
		redirectUri: string;
		challenge: string;
		scope: string;
		nonce: string | null;
		state: string;
	},
): Promise<Response> {
	const code = randomId(32);
	const now = Date.now();
	await db.prepare("DELETE FROM oauth_codes WHERE expires_at < ?").bind(now).run();
	await db
		.prepare(
			`INSERT INTO oauth_codes (id, client_id, user_id, redirect_uri, code_challenge, scope, nonce, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			await sha256hex(code),
			input.client.id,
			input.user.id,
			input.redirectUri,
			input.challenge,
			input.scope,
			input.nonce,
			now + CODE_TTL_MS,
		)
		.run();
	const params: Record<string, string> = { code };
	if (input.state) params.state = input.state;
	return oauthRedirect(input.redirectUri, params);
}

export async function handleToken(req: Request, db: D1Database, keys: JwtKeys): Promise<Response> {
	const ct = req.headers.get("content-type") ?? "";
	let body: Record<string, string> = {};
	if (ct.includes("application/json")) {
		body = (await req.json()) as Record<string, string>;
	} else {
		const form = await req.formData();
		form.forEach((v, k) => {
			if (typeof v === "string") body[k] = v;
		});
	}
	const grant = body.grant_type;
	if (grant === "authorization_code") {
		return tokenFromCode(db, keys, body);
	}
	if (grant === "refresh_token") {
		return tokenFromRefresh(db, keys, body);
	}
	return json({ error: "unsupported_grant_type" }, 400);
}

async function tokenFromCode(
	db: D1Database,
	keys: JwtKeys,
	body: Record<string, string>,
): Promise<Response> {
	const code = body.code ?? "";
	const redirectUri = body.redirect_uri ?? "";
	const clientId = body.client_id ?? "";
	const verifier = body.code_verifier ?? "";
	if (!code || !redirectUri || !clientId || !verifier) {
		return json({ error: "invalid_request" }, 400);
	}
	const client = await loadClient(db, clientId);
	if (!client) return json({ error: "invalid_client" }, 401);
	const row = await db
		.prepare("SELECT * FROM oauth_codes WHERE id = ?")
		.bind(await sha256hex(code))
		.first<CodeRow>();
	if (!row) return json({ error: "invalid_grant" }, 400);
	await db.prepare("DELETE FROM oauth_codes WHERE id = ?").bind(row.id).run();
	if (row.expires_at < Date.now()) return json({ error: "invalid_grant" }, 400);
	if (row.client_id !== clientId || row.redirect_uri !== redirectUri) {
		return json({ error: "invalid_grant" }, 400);
	}
	if ((await sha256b64url(verifier)) !== row.code_challenge) {
		return json({ error: "invalid_grant" }, 400);
	}
	const user = await db
		.prepare("SELECT id, username FROM users WHERE id = ?")
		.bind(row.user_id)
		.first<UserRow>();
	if (!user) return json({ error: "invalid_grant" }, 400);
	return issueTokens(db, keys, { user, clientId, scope: row.scope, nonce: row.nonce });
}

async function tokenFromRefresh(
	db: D1Database,
	keys: JwtKeys,
	body: Record<string, string>,
): Promise<Response> {
	const refresh = body.refresh_token ?? "";
	const clientId = body.client_id ?? "";
	if (!refresh || !clientId) return json({ error: "invalid_request" }, 400);
	const row = await db
		.prepare("SELECT * FROM oauth_refresh WHERE id = ?")
		.bind(await sha256hex(refresh))
		.first<{ id: string; client_id: string; user_id: string; scope: string; expires_at: number }>();
	if (!row || row.client_id !== clientId || row.expires_at < Date.now()) {
		return json({ error: "invalid_grant" }, 400);
	}
	await db.prepare("DELETE FROM oauth_refresh WHERE id = ?").bind(row.id).run();
	const user = await db
		.prepare("SELECT id, username FROM users WHERE id = ?")
		.bind(row.user_id)
		.first<UserRow>();
	if (!user) return json({ error: "invalid_grant" }, 400);
	return issueTokens(db, keys, { user, clientId, scope: row.scope, nonce: null });
}

async function issueTokens(
	db: D1Database,
	keys: JwtKeys,
	input: { user: UserRow; clientId: string; scope: string; nonce: string | null },
): Promise<Response> {
	const refresh = randomId(32);
	await db
		.prepare(
			"INSERT INTO oauth_refresh (id, client_id, user_id, scope, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.bind(
			await sha256hex(refresh),
			input.clientId,
			input.user.id,
			input.scope,
			Date.now() + REFRESH_TTL_MS,
			Date.now(),
		)
		.run();
	const access_token = await signAccessToken(keys, {
		sub: input.user.id,
		username: input.user.username,
		clientId: input.clientId,
		scope: input.scope,
		nonce: input.nonce,
	});
	const id_token = input.scope.includes("openid")
		? await signIdToken(keys, {
				sub: input.user.id,
				username: input.user.username,
				clientId: input.clientId,
				nonce: input.nonce,
			})
		: undefined;
	return json({
		token_type: "Bearer",
		access_token,
		refresh_token: refresh,
		expires_in: 3600,
		scope: input.scope,
		id_token,
		username: input.user.username,
		sub: input.user.id,
	});
}

export async function handleUserinfo(req: Request, db: D1Database, keys: JwtKeys): Promise<Response> {
	const header = req.headers.get("authorization") ?? "";
	const token = header.startsWith("Bearer ") ? header.slice(7) : "";
	if (!token) return json({ error: "invalid_token" }, 401);
	const pub = await crypto.subtle.importKey(
		"jwk",
		keys.publicJwk,
		{ name: "ECDSA", namedCurve: "P-256" },
		true,
		["verify"],
	);
	const parts = token.split(".");
	if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return json({ error: "invalid_token" }, 401);
	const { fromB64url, enc } = await import("./util.ts");
	const ok = await crypto.subtle.verify(
		{ name: "ECDSA", hash: "SHA-256" },
		pub,
		fromB64url(parts[2]) as BufferSource,
		enc.encode(`${parts[0]}.${parts[1]}`),
	);
	if (!ok) return json({ error: "invalid_token" }, 401);
	let claims: { sub?: string; exp?: number; username?: string; preferred_username?: string; scope?: string };
	try {
		claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as typeof claims;
	} catch {
		return json({ error: "invalid_token" }, 401);
	}
	if (!claims.sub || (claims.exp ?? 0) < Math.floor(Date.now() / 1000)) {
		return json({ error: "invalid_token" }, 401);
	}
	const user = await db.prepare("SELECT id, username FROM users WHERE id = ?").bind(claims.sub).first<UserRow>();
	if (!user) return json({ error: "invalid_token" }, 401);
	const profile = await loadProfile(db, user.id);
	return json(toUserinfo(user, profile, claims.scope ?? "openid profile"));
}

export function discovery(): Record<string, unknown> {
	return {
		issuer: ISSUER,
		authorization_endpoint: `${ISSUER}/oauth/authorize`,
		token_endpoint: `${ISSUER}/oauth/token`,
		userinfo_endpoint: `${ISSUER}/oauth/userinfo`,
		jwks_uri: `${ISSUER}/oauth/jwks`,
		revocation_endpoint: `${ISSUER}/oauth/revoke`,
		response_types_supported: ["code"],
		grant_types_supported: ["authorization_code", "refresh_token"],
		code_challenge_methods_supported: ["S256"],
		scopes_supported: ["openid", "profile"],
		claims_supported: [
			"sub",
			"preferred_username",
			"username",
			"name",
			"given_name",
			"family_name",
			"nickname",
			"picture",
			"background",
			"bio",
			"website",
			"email",
			"locale",
			"zoneinfo",
			"birthdate",
			"location",
			"organization",
			"phone_number",
			"updated_at",
		],
		token_endpoint_auth_methods_supported: ["none"],
		subject_types_supported: ["public"],
		id_token_signing_alg_values_supported: ["ES256"],
	};
}
