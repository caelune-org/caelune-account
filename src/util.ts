export const enc = new TextEncoder();
export const dec = new TextDecoder();

export const RP_ID = "caelune.org";
export const RP_NAME = "Caelune";
export const ISSUER = "https://account.caelune.org";
export const COOKIE = "caelune_sid";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/;

export const FIRST_PARTY_ORIGINS = [
	"https://account.caelune.org",
	"https://caelune.org",
	"https://mail.caelune.org",
];

export function randomId(bytes = 24): string {
	const u8 = crypto.getRandomValues(new Uint8Array(bytes));
	return b64url(u8);
}

export function b64url(data: ArrayBuffer | Uint8Array): string {
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	let bin = "";
	for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
	return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array {
	const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
	const bin = atob(padded);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

export function u8ToB64(u8: Uint8Array): string {
	let bin = "";
	for (let i = 0; i < u8.length; i += 1024) {
		bin += String.fromCharCode(...u8.subarray(i, i + 1024));
	}
	return btoa(bin);
}

export function b64ToU8(b64: string): Uint8Array {
	return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
}

export async function sha256hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", enc.encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256b64url(text: string): Promise<string> {
	return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
	const h = new Headers(headers);
	h.set("content-type", "application/json; charset=utf-8");
	h.set("cache-control", "no-store");
	return new Response(JSON.stringify(data), { status, headers: h });
}

export function cookieHeader(token: string, maxAge: number, url: string): string {
	const secure = new URL(url).protocol === "https:" ? "; Secure" : "";
	const domain = new URL(url).hostname.endsWith("caelune.org") ? "; Domain=caelune.org" : "";
	return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}${domain}`;
}

export function clearCookieHeader(url: string): string {
	const secure = new URL(url).protocol === "https:" ? "; Secure" : "";
	const domain = new URL(url).hostname.endsWith("caelune.org") ? "; Domain=caelune.org" : "";
	return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}${domain}`;
}

export function getCookie(req: Request, name: string): string | null {
	const header = req.headers.get("cookie");
	if (!header) return null;
	for (const part of header.split(";")) {
		const idx = part.indexOf("=");
		if (idx <= 0) continue;
		if (part.slice(0, idx).trim() === name) {
			return decodeURIComponent(part.slice(idx + 1).trim());
		}
	}
	return null;
}

export function passkeyNameFromUa(ua: string | undefined): string {
	if (!ua) return "Passkey";
	if (/iPhone|iPad/.test(ua)) return "iPhone/iPad passkey";
	if (/Android/.test(ua)) return "Android passkey";
	if (/Mac OS/.test(ua)) return "Mac passkey";
	if (/Windows/.test(ua)) return "Windows passkey";
	if (/Linux/.test(ua)) return "Linux passkey";
	return "Passkey";
}

export async function ipAllowed(db: D1Database, ipHash: string, perHour: number): Promise<boolean> {
	const minute = Math.floor(Date.now() / 60_000);
	await db
		.prepare(
			`INSERT INTO ip_rate (ip, minute, requests) VALUES (?, ?, 1)
       ON CONFLICT(ip, minute) DO UPDATE SET requests = requests + 1`,
		)
		.bind(ipHash, minute)
		.run();
	const row = await db
		.prepare("SELECT SUM(requests) AS h FROM ip_rate WHERE ip = ? AND minute > ?")
		.bind(ipHash, minute - 60)
		.first<{ h: number | null }>();
	return (row?.h ?? 0) <= perHour;
}
