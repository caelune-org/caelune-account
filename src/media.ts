import { fail, ok } from "./http.ts";
import {
	deleteMediaUrl,
	isMediaKind,
	isObjectKeyPart,
	MEDIA_PREFIX,
	type MediaKind,
} from "./media-key.ts";
import { loadProfile, saveProfile } from "./profile.ts";
import { authFromRequest } from "./session.ts";
import { ipAllowed, randomId, sha256hex } from "./util.ts";

const LIMITS: Record<MediaKind, { maxBytes: number; maxW: number; maxH: number; min: number }> = {
	picture: { maxBytes: 2 * 1024 * 1024, maxW: 2048, maxH: 2048, min: 32 },
	background: { maxBytes: 4 * 1024 * 1024, maxW: 4096, maxH: 4096, min: 32 },
};

function u16be(b: Uint8Array, i: number): number {
	return (b[i]! << 8) | b[i + 1]!;
}

function u16le(b: Uint8Array, i: number): number {
	return b[i]! | (b[i + 1]! << 8);
}

function u32be(b: Uint8Array, i: number): number {
	return ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
}

function sniff(bytes: Uint8Array): { mime: string } | null {
	if (bytes.length < 12) return null;
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg" };
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { mime: "image/png" };
	if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return { mime: "image/gif" };
	if (
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		return { mime: "image/webp" };
	}
	return null;
}

function jpegSize(b: Uint8Array): { w: number; h: number } | null {
	let i = 2;
	while (i + 8 < b.length) {
		if (b[i] !== 0xff) return null;
		while (i < b.length && b[i] === 0xff) i++;
		if (i >= b.length) return null;
		const marker = b[i++]!;
		if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
		if (i + 1 >= b.length) return null;
		const len = u16be(b, i);
		if (len < 2 || i + len > b.length) return null;
		if (marker >= 0xc0 && marker <= 0xc3) {
			return { h: u16be(b, i + 3), w: u16be(b, i + 5) };
		}
		i += len;
	}
	return null;
}

function webpSize(b: Uint8Array): { w: number; h: number } | null {
	if (b.length < 30) return null;
	const tag = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
	if (tag === "VP8X") {
		const w = 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16));
		const h = 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16));
		return { w, h };
	}
	if (tag === "VP8 ") {
		const i = 20;
		if (b[i + 3] !== 0x9d || b[i + 4] !== 0x01 || b[i + 5] !== 0x2a) return null;
		return { w: u16le(b, i + 6) & 0x3fff, h: u16le(b, i + 8) & 0x3fff };
	}
	if (tag === "VP8L") {
		if (b[20] !== 0x2f) return null;
		const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
		return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
	}
	return null;
}

function imageSize(bytes: Uint8Array, mime: string): { w: number; h: number } | null {
	if (mime === "image/png" && bytes.length >= 24) return { w: u32be(bytes, 16), h: u32be(bytes, 20) };
	if (mime === "image/gif" && bytes.length >= 10) return { w: u16le(bytes, 6), h: u16le(bytes, 8) };
	if (mime === "image/jpeg") return jpegSize(bytes);
	if (mime === "image/webp") return webpSize(bytes);
	return null;
}

async function readBytes(
	req: Request,
	max: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; code: "media_too_large" | "media_invalid" }> {
	const declared = Number(req.headers.get("content-length") || "0");
	const ct = req.headers.get("content-type") ?? "";
	const cap = ct.includes("multipart/form-data") ? max + 64 * 1024 : max;
	if (declared > cap) return { ok: false, code: "media_too_large" };
	if (ct.includes("multipart/form-data")) {
		let form: FormData;
		try {
			form = await req.formData();
		} catch {
			return { ok: false, code: "media_invalid" };
		}
		const file = form.get("file");
		if (!(file instanceof File)) return { ok: false, code: "media_invalid" };
		if (file.size > max) return { ok: false, code: "media_too_large" };
		return { ok: true, bytes: new Uint8Array(await file.arrayBuffer()) };
	}
	const buf = await req.arrayBuffer();
	if (buf.byteLength > max) return { ok: false, code: "media_too_large" };
	if (buf.byteLength < 12) return { ok: false, code: "media_invalid" };
	return { ok: true, bytes: new Uint8Array(buf) };
}

export async function handleUploadMedia(
	req: Request,
	db: D1Database,
	r2: R2Bucket,
	kind: MediaKind,
): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const ip = req.headers.get("cf-connecting-ip") ?? "local";
	if (!(await ipAllowed(db, await sha256hex(ip), 12))) return fail("rate_limited");
	const limit = LIMITS[kind];
	const body = await readBytes(req, limit.maxBytes);
	if (!body.ok) return fail(body.code);
	const type = sniff(body.bytes);
	if (!type) return fail("media_invalid");
	const size = imageSize(body.bytes, type.mime);
	if (!size || size.w < limit.min || size.h < limit.min || size.w > limit.maxW || size.h > limit.maxH) {
		return fail("media_invalid");
	}
	const id = randomId(12);
	const key = `${auth.user.id}/${kind}/${id}`;
	await r2.put(key, body.bytes, {
		httpMetadata: {
			contentType: type.mime,
			cacheControl: "public, max-age=31536000, immutable",
		},
		customMetadata: { mime: type.mime },
	});
	const url = `${MEDIA_PREFIX}${key}`;
	const current = await loadProfile(db, auth.user.id);
	const previous = current[kind];
	current[kind] = url;
	current.updatedAt = Date.now();
	await saveProfile(db, auth.user.id, current);
	if (previous && previous !== url) await deleteMediaUrl(r2, previous);
	return ok({ profile: current });
}

export async function handleDeleteMedia(
	req: Request,
	db: D1Database,
	r2: R2Bucket,
	kind: MediaKind,
): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const current = await loadProfile(db, auth.user.id);
	const previous = current[kind];
	if (!previous) return ok({ profile: current });
	current[kind] = "";
	current.updatedAt = Date.now();
	await saveProfile(db, auth.user.id, current);
	await deleteMediaUrl(r2, previous);
	return ok({ profile: current });
}

export async function handleServeMedia(r2: R2Bucket, userId: string, kind: string, id: string): Promise<Response> {
	if (!isObjectKeyPart(userId) || !isObjectKeyPart(id) || !isMediaKind(kind)) {
		return new Response(null, { status: 404 });
	}
	const obj = await r2.get(`${userId}/${kind}/${id}`);
	if (!obj) return new Response(null, { status: 404 });
	const bytes = new Uint8Array(await obj.arrayBuffer());
	const mime = obj.httpMetadata?.contentType || obj.customMetadata?.mime || sniff(bytes)?.mime;
	if (!mime || !mime.startsWith("image/")) return new Response(null, { status: 404 });
	const headers = new Headers();
	headers.set("Content-Type", mime);
	headers.set("Cache-Control", "public, max-age=31536000, immutable");
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("Access-Control-Allow-Origin", "*");
	headers.set("Content-Disposition", "inline");
	return new Response(bytes, { headers });
}
