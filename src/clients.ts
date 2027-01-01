import { fail, ok, readJson } from "./http.ts";
import { authFromRequest } from "./session.ts";
import { randomId } from "./util.ts";

const MAX_CLIENTS = 20;
const MAX_URIS = 8;

interface ClientRow {
	id: string;
	name: string;
	redirect_uris: string;
	first_party: number;
	created_at: number;
	owner_id: string | null;
}

function publicClient(row: ClientRow) {
	return {
		id: row.id,
		name: row.name,
		redirectUris: parseStored(row.redirect_uris),
		createdAt: row.created_at,
	};
}

function parseStored(raw: string): string[] {
	try {
		const list = JSON.parse(raw) as unknown;
		return Array.isArray(list) ? list.filter((u) => typeof u === "string") : [];
	} catch {
		return [];
	}
}

export function validRedirect(uri: string): boolean {
	if (uri.length < 8 || uri.length > 512) return false;
	let u: URL;
	try {
		u = new URL(uri);
	} catch {
		return false;
	}
	if (u.hash || u.username || u.password) return false;
	const host = u.hostname.replace(/^\[|\]$/g, "");
	const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
	if (u.protocol === "http:") return local;
	if (u.protocol === "javascript:" || u.protocol === "data:" || u.protocol === "file:") return false;
	return u.protocol.length > 2;
}

function readUris(raw: unknown): string[] | undefined {
	const list = Array.isArray(raw)
		? raw
		: typeof raw === "string"
			? raw.split(/\n/)
			: undefined;
	if (!list) return undefined;
	const uris = [...new Set(list.map((u) => String(u).trim()).filter(Boolean))];
	if (uris.length < 1 || uris.length > MAX_URIS) return undefined;
	if (uris.some((u) => !validRedirect(u))) return undefined;
	return uris;
}

export async function handleListClients(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const rows = await db
		.prepare(
			"SELECT id, name, redirect_uris, first_party, created_at, owner_id FROM oauth_clients WHERE owner_id = ? ORDER BY created_at DESC",
		)
		.bind(auth.user.id)
		.all<ClientRow>();
	return ok({ clients: rows.results.map(publicClient) });
}

export async function handleCreateClient(req: Request, db: D1Database): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const body = await readJson<{ name?: string; redirectUris?: unknown }>(req);
	if (!body) return fail("invalid_request");
	const name = (body.name ?? "").trim();
	if (name.length < 1 || name.length > 40) return fail("name_invalid");
	const uris = readUris(body.redirectUris);
	if (!uris) return fail("redirect_invalid");
	const count = await db
		.prepare("SELECT COUNT(*) AS n FROM oauth_clients WHERE owner_id = ?")
		.bind(auth.user.id)
		.first<{ n: number }>();
	if ((count?.n ?? 0) >= MAX_CLIENTS) return fail("client_limit");
	const id = `app_${randomId(9)}`;
	const now = Date.now();
	await db
		.prepare(
			"INSERT INTO oauth_clients (id, name, redirect_uris, first_party, created_at, owner_id) VALUES (?, ?, ?, 0, ?, ?)",
		)
		.bind(id, name, JSON.stringify(uris), now, auth.user.id)
		.run();
	return ok({ client: { id, name, redirectUris: uris, createdAt: now } }, 201);
}

export async function handleUpdateClient(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const row = await ownedClient(db, id, auth.user.id);
	if (!row) return fail("client_not_found");
	const body = await readJson<{ name?: string; redirectUris?: unknown }>(req);
	if (!body) return fail("invalid_request");
	let name = row.name;
	if (body.name !== undefined) {
		name = body.name.trim();
		if (name.length < 1 || name.length > 40) return fail("name_invalid");
	}
	let uris = parseStored(row.redirect_uris);
	if (body.redirectUris !== undefined) {
		const next = readUris(body.redirectUris);
		if (!next) return fail("redirect_invalid");
		uris = next;
	}
	await db
		.prepare("UPDATE oauth_clients SET name = ?, redirect_uris = ? WHERE id = ?")
		.bind(name, JSON.stringify(uris), id)
		.run();
	return ok({ client: { id, name, redirectUris: uris, createdAt: row.created_at } });
}

export async function handleDeleteClient(req: Request, db: D1Database, id: string): Promise<Response> {
	const auth = await authFromRequest(db, req);
	if (!auth) return fail("unauthenticated");
	const row = await ownedClient(db, id, auth.user.id);
	if (!row) return fail("client_not_found");
	await db.batch([
		db.prepare("DELETE FROM oauth_codes WHERE client_id = ?").bind(id),
		db.prepare("DELETE FROM oauth_refresh WHERE client_id = ?").bind(id),
		db.prepare("DELETE FROM oauth_clients WHERE id = ?").bind(id),
	]);
	return ok({ ok: true });
}

async function ownedClient(db: D1Database, id: string, ownerId: string): Promise<ClientRow | null> {
	const row = await db
		.prepare(
			"SELECT id, name, redirect_uris, first_party, created_at, owner_id FROM oauth_clients WHERE id = ? AND owner_id = ? AND first_party = 0",
		)
		.bind(id, ownerId)
		.first<ClientRow>();
	return row;
}
