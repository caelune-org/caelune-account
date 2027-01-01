import { ACCESS_TTL_S, ISSUER, b64url, enc, fromB64url } from "./util.ts";

export interface JwtKeys {
	privateKey: CryptoKey;
	publicJwk: JsonWebKey;
	kid: string;
}

async function kidFromJwk(jwk: JsonWebKey): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", enc.encode(`${jwk.x}.${jwk.y}`));
	return b64url(digest).slice(0, 12);
}

export async function loadKeys(jwkJson: string): Promise<JwtKeys> {
	const jwk = JSON.parse(jwkJson) as JsonWebKey;
	const privateKey = await crypto.subtle.importKey(
		"jwk",
		jwk,
		{ name: "ECDSA", namedCurve: "P-256" },
		true,
		["sign"],
	);
	const kid = await kidFromJwk(jwk);
	const publicJwk = {
		kty: "EC",
		crv: jwk.crv,
		x: jwk.x,
		y: jwk.y,
		use: "sig",
		alg: "ES256",
		kid,
	} as JsonWebKey;
	return { privateKey, publicJwk, kid };
}

export async function signAccessToken(
	keys: JwtKeys,
	input: { sub: string; username: string; clientId: string; scope: string; nonce?: string | null },
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const claims: Record<string, unknown> = {
		iss: ISSUER,
		sub: input.sub,
		aud: input.clientId,
		username: input.username,
		preferred_username: input.username,
		scope: input.scope,
		iat: now,
		exp: now + ACCESS_TTL_S,
	};
	if (input.nonce) claims.nonce = input.nonce;
	const header = b64url(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT", kid: keys.kid })));
	const payload = b64url(enc.encode(JSON.stringify(claims)));
	const sig = await crypto.subtle.sign(
		{ name: "ECDSA", hash: "SHA-256" },
		keys.privateKey,
		enc.encode(`${header}.${payload}`),
	);
	return `${header}.${payload}.${b64url(sig)}`;
}

export async function signIdToken(
	keys: JwtKeys,
	input: { sub: string; username: string; clientId: string; nonce?: string | null },
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const claims: Record<string, unknown> = {
		iss: ISSUER,
		sub: input.sub,
		aud: input.clientId,
		preferred_username: input.username,
		username: input.username,
		iat: now,
		exp: now + ACCESS_TTL_S,
	};
	if (input.nonce) claims.nonce = input.nonce;
	const header = b64url(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT", kid: keys.kid })));
	const payload = b64url(enc.encode(JSON.stringify(claims)));
	const sig = await crypto.subtle.sign(
		{ name: "ECDSA", hash: "SHA-256" },
		keys.privateKey,
		enc.encode(`${header}.${payload}`),
	);
	return `${header}.${payload}.${b64url(sig)}`;
}

export function decodeJwtUnverified(token: string): Record<string, unknown> | null {
	const parts = token.split(".");
	if (parts.length !== 3 || !parts[1]) return null;
	try {
		return JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as Record<string, unknown>;
	} catch {
		return null;
	}
}
