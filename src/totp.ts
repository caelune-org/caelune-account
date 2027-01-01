const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function randomTotpSecret(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(20));
	return encodeBase32(bytes);
}

export function encodeBase32(bytes: Uint8Array): string {
	let bits = 0;
	let value = 0;
	let out = "";
	for (const b of bytes) {
		value = (value << 8) | b;
		bits += 8;
		while (bits >= 5) {
			out += BASE32[(value >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
	return out;
}

export function decodeBase32(raw: string): Uint8Array {
	const clean = raw.toUpperCase().replace(/[\s=]/g, "");
	let bits = 0;
	let value = 0;
	const out: number[] = [];
	for (const ch of clean) {
		const idx = BASE32.indexOf(ch);
		if (idx < 0) throw new Error("invalid");
		value = (value << 5) | idx;
		bits += 5;
		if (bits >= 8) {
			out.push((value >>> (bits - 8)) & 0xff);
			bits -= 8;
		}
	}
	return new Uint8Array(out);
}

export async function totpCode(secret: string, atMs = Date.now()): Promise<string> {
	const counter = Math.floor(atMs / 1000 / 30);
	const counterBytes = new Uint8Array(8);
	let tmp = counter;
	for (let i = 7; i >= 0; i--) {
		counterBytes[i] = tmp & 0xff;
		tmp = Math.floor(tmp / 256);
	}
	const keyBytes = decodeBase32(secret);
	const key = await crypto.subtle.importKey("raw", keyBytes as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, [
		"sign",
	]);
	const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counterBytes));
	const offset = hmac[hmac.length - 1]! & 0x0f;
	const binary =
		((hmac[offset]! & 0x7f) << 24) |
		((hmac[offset + 1]! & 0xff) << 16) |
		((hmac[offset + 2]! & 0xff) << 8) |
		(hmac[offset + 3]! & 0xff);
	return (binary % 1_000_000).toString().padStart(6, "0");
}

export async function totpMatches(secret: string, code: string, atMs = Date.now()): Promise<boolean> {
	const digits = code.replace(/\s/g, "");
	if (!/^\d{6}$/.test(digits)) return false;
	for (const delta of [-1, 0, 1]) {
		if ((await totpCode(secret, atMs + delta * 30_000)) === digits) return true;
	}
	return false;
}

export function otpauthUri(username: string, secret: string): string {
	const label = encodeURIComponent(`Caelune:${username}`);
	const params = new URLSearchParams({
		secret,
		issuer: "Caelune",
		algorithm: "SHA1",
		digits: "6",
		period: "30",
	});
	return `otpauth://totp/${label}?${params.toString()}`;
}
