import { b64url, enc, fromB64url } from "./util.ts";

export const PASSWORD_ITERS = 100_000;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

export function passwordIssue(password: string): "password_too_short" | "password_too_long" | null {
	if (password.length < MIN_PASSWORD) return "password_too_short";
	if (password.length > MAX_PASSWORD) return "password_too_long";
	return null;
}

export function randomSalt(): Uint8Array {
	return crypto.getRandomValues(new Uint8Array(16));
}

export async function hashPassword(password: string, salt: Uint8Array, iters = PASSWORD_ITERS): Promise<string> {
	const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits(
		{ name: "PBKDF2", salt: salt as BufferSource, iterations: iters, hash: "SHA-256" },
		key,
		256,
	);
	return b64url(bits);
}

export async function verifyPassword(
	password: string,
	saltB64: string,
	hash: string,
	iters: number,
): Promise<boolean> {
	const salt = fromB64url(saltB64);
	const next = await hashPassword(password, salt, iters);
	return timingEqual(next, hash);
}

export function timingEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}
