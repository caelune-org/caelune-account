import { fail, ok, readJson } from "./http.ts";
import { deleteMediaUrl, isHostedMediaUrl } from "./media-key.ts";
import { authFromRequest } from "./session.ts";

export const PROFILE_KEYS = [
	"name",
	"givenName",
	"familyName",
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
	"phone",
] as const;

export type ProfileKey = (typeof PROFILE_KEYS)[number];
export type Profile = Record<ProfileKey, string> & { updatedAt: number };

const MAX: Record<ProfileKey, number> = {
	name: 80,
	givenName: 40,
	familyName: 40,
	nickname: 40,
	picture: 512,
	background: 512,
	bio: 500,
	website: 512,
	email: 120,
	locale: 16,
	zoneinfo: 64,
	birthdate: 10,
	location: 80,
	organization: 80,
	phone: 32,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOCALE_RE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const PHONE_RE = /^\+?[0-9 .()\-]{3,32}$/;

export function emptyProfile(): Profile {
	const p = { updatedAt: 0 } as Profile;
	for (const key of PROFILE_KEYS) p[key] = "";
	return p;
}

export function parseProfile(raw: string | null | undefined): Profile {
	const next = emptyProfile();
	if (!raw) return next;
	try {
		const data = JSON.parse(raw) as Record<string, unknown>;
		for (const key of PROFILE_KEYS) {
			if (typeof data[key] === "string") next[key] = data[key];
		}
		if (typeof data.updatedAt === "number") next.updatedAt = data.updatedAt;
	} catch {
		/* ignore */
	}
	return next;
}

function validUrl(value: string): boolean {
	try {
		const u = new URL(value);
		return u.protocol === "https:" || u.protocol === "http:";
	} catch {
		return false;
	}
}

export function sanitizeProfile(input: unknown, current: Profile): Profile | null {
	if (!input || typeof input !== "object") return null;
	const body = input as Record<string, unknown>;
	const next: Profile = { ...current, updatedAt: Date.now() };
	for (const key of PROFILE_KEYS) {
		if (!(key in body)) continue;
		if (typeof body[key] !== "string") return null;
		const value = body[key].trim();
		if (value.length > MAX[key]) return null;
		if (!value) {
			next[key] = "";
			continue;
		}
		if (key === "website" && !validUrl(value)) return null;
		if ((key === "picture" || key === "background") && value !== current[key] && !isHostedMediaUrl(value)) {
			return null;
		}
		if (key === "email" && !EMAIL_RE.test(value)) return null;
		if (key === "birthdate" && !DATE_RE.test(value)) return null;
		if (key === "locale" && !LOCALE_RE.test(value)) return null;
		if (key === "phone" && !PHONE_RE.test(value)) return null;
		next[key] = value;
	}
	return next;
}

export async function loadProfile(db: D1Database, userId: string): Promise<Profile> {
	const row = await db.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(userId).first<{ data: string }>();
	return parseProfile(row?.data);
}

export function toUserinfo(
	user: { id: string; username: string },
	profile: Profile,
	scope: string,
): Record<string, unknown> {
	const out: Record<string, unknown> = {
		sub: user.id,
		preferred_username: user.username,
		username: user.username,
	};
	const parts = new Set(scope.split(/\s+/));
	if (!parts.has("profile")) return out;
	const name = profile.name || user.username;
	out.name = name;
	const put = (claim: string, value: string) => {
		if (value) out[claim] = value;
	};
	put("given_name", profile.givenName);
	put("family_name", profile.familyName);
	put("nickname", profile.nickname);
	put("picture", profile.picture);
	put("background", profile.background);
	put("bio", profile.bio);
	put("website", profile.website);
	put("email", profile.email);
	put("locale", profile.locale);
	put("zoneinfo", profile.zoneinfo);
	put("birthdate", profile.birthdate);
	put("location", profile.location);
	put("organization", profile.organization);
	put("phone_number", profile.phone);
	if (profile.updatedAt) out.updated_at = Math.floor(profile.updatedAt / 1000);
	return out;
}

export async function saveProfile(db: D1Database, userId: string, profile: Profile): Promise<void> {
	await db
		.prepare(
			`INSERT INTO profiles (user_id, data, updated_at) VALUES (?, ?, ?)
			 ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
		)
		.bind(userId, JSON.stringify(profile), profile.updatedAt)
		.run();
}

export async function handlePatchProfile(req: Request, db: D1Database, r2: R2Bucket): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const body = await readJson(req);
	if (!body) return fail("invalid_request");
	const current = await loadProfile(db, auth.user.id);
	const next = sanitizeProfile(body, current);
	if (!next) return fail("profile_invalid");
	await saveProfile(db, auth.user.id, next);
	if (current.picture && current.picture !== next.picture) await deleteMediaUrl(r2, current.picture);
	if (current.background && current.background !== next.background) await deleteMediaUrl(r2, current.background);
	return ok({ profile: next });
}
