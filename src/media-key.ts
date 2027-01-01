import { ISSUER } from "./util.ts";

export type MediaKind = "picture" | "background";

export const MEDIA_PREFIX = `${ISSUER}/media/`;
const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;
const KINDS = new Set<MediaKind>(["picture", "background"]);

export function isMediaKind(value: string): value is MediaKind {
	return KINDS.has(value as MediaKind);
}

export function isObjectKeyPart(value: string): boolean {
	return KEY_RE.test(value);
}

export function mediaKeyFromUrl(url: string): string | null {
	if (!url.startsWith(MEDIA_PREFIX)) return null;
	const parts = url.slice(MEDIA_PREFIX.length).split("/");
	if (parts.length !== 3) return null;
	const [userId, kind, id] = parts;
	if (!userId || !id || !KEY_RE.test(userId) || !KEY_RE.test(id) || !isMediaKind(kind)) return null;
	return `${userId}/${kind}/${id}`;
}

export function isHostedMediaUrl(url: string): boolean {
	return mediaKeyFromUrl(url) !== null;
}

export async function deleteMediaUrl(r2: R2Bucket, url: string): Promise<void> {
	const key = mediaKeyFromUrl(url);
	if (key) await r2.delete(key);
}
