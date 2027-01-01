const ISSUER = "https://account.caelune.org";
const enc = new TextEncoder();

function b64url(data) {
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	let bin = "";
	for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
	return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s) {
	const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
	const bin = atob(padded);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

function randomId(bytes = 32) {
	return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function sha256b64url(text) {
	return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

function readJson(key, store) {
	try {
		return JSON.parse(store.getItem(key) || "null");
	} catch {
		return null;
	}
}

function fromUserinfo(data) {
	return {
		id: String(data.sub || ""),
		username: String(data.preferred_username || data.username || ""),
		name: String(data.name || ""),
		givenName: String(data.given_name || ""),
		familyName: String(data.family_name || ""),
		nickname: String(data.nickname || ""),
		picture: String(data.picture || ""),
		background: String(data.background || ""),
		bio: String(data.bio || ""),
		website: String(data.website || ""),
		email: String(data.email || ""),
		locale: String(data.locale || ""),
		zoneinfo: String(data.zoneinfo || ""),
		birthdate: String(data.birthdate || ""),
		location: String(data.location || ""),
		organization: String(data.organization || ""),
		phone: String(data.phone_number || ""),
		updatedAt: Number(data.updated_at || 0),
	};
}

async function fetchUserinfo(token) {
	const res = await fetch(ISSUER + "/oauth/userinfo", {
		headers: { Authorization: "Bearer " + token },
	});
	if (!res.ok) return null;
	return fromUserinfo(await res.json());
}

export class Caelune {
	constructor(opts) {
		const o = typeof opts === "string" ? { clientId: opts } : opts || {};
		this.clientId = o.clientId;
		this.redirectUri = o.redirectUri || (typeof location === "undefined" ? "" : location.origin + location.pathname);
		const memory = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
		this._store =
			o.storage === "session" && typeof sessionStorage !== "undefined"
				? sessionStorage
				: typeof localStorage !== "undefined"
					? localStorage
					: memory;
		this._key = "caelune:" + this.clientId;
		this._pending = "caelune:pending:" + this.clientId;
	}

	get token() {
		return this.session?.accessToken ?? null;
	}

	get user() {
		return this.session?.user ?? null;
	}

	get session() {
		return readJson(this._key, this._store);
	}

	async current() {
		const fromUrl = await this._callback();
		if (fromUrl) return fromUrl;
		const session = this.session;
		if (!session) return null;
		if (session.expiresAt - 60_000 > Date.now()) return session.user;
		if (session.refreshToken) {
			const next = await this._refresh(session.refreshToken);
			if (next) return next;
		}
		this._store.removeItem(this._key);
		return null;
	}

	async signIn() {
		const user = await this.current();
		if (user) return user;
		const verifier = randomId(32);
		const state = randomId(16);
		sessionStorage.setItem(
			this._pending,
			JSON.stringify({ verifier, state, redirectUri: this.redirectUri }),
		);
		const url = new URL(ISSUER + "/oauth/authorize");
		url.searchParams.set("client_id", this.clientId);
		url.searchParams.set("redirect_uri", this.redirectUri);
		url.searchParams.set("response_type", "code");
		url.searchParams.set("scope", "openid profile");
		url.searchParams.set("state", state);
		url.searchParams.set("code_challenge", await sha256b64url(verifier));
		url.searchParams.set("code_challenge_method", "S256");
		location.assign(url.toString());
		return new Promise(() => {});
	}

	async signOut() {
		const session = this.session;
		this._store.removeItem(this._key);
		if (session?.refreshToken) {
			await fetch(ISSUER + "/oauth/revoke", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ token: session.refreshToken }),
			}).catch(() => undefined);
		}
	}

	async _callback() {
		if (typeof location === "undefined") return null;
		const params = new URLSearchParams(location.search);
		const code = params.get("code");
		const err = params.get("error");
		if (!code && !err) return null;
		const pending = readJson(this._pending, sessionStorage);
		sessionStorage.removeItem(this._pending);
		history.replaceState(null, "", location.pathname);
		if (err) throw new Error(err === "access_denied" ? "登录已取消" : "登录失败");
		if (!pending || params.get("state") !== pending.state) throw new Error("登录状态无效");
		const res = await fetch(ISSUER + "/oauth/token", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				grant_type: "authorization_code",
				code,
				redirect_uri: pending.redirectUri,
				client_id: this.clientId,
				code_verifier: pending.verifier,
			}),
		});
		return this._save(await res.json(), res.ok);
	}

	async _refresh(refreshToken) {
		const res = await fetch(ISSUER + "/oauth/token", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				grant_type: "refresh_token",
				refresh_token: refreshToken,
				client_id: this.clientId,
			}),
		});
		if (!res.ok) return null;
		try {
			return this._save(await res.json(), true);
		} catch {
			return null;
		}
	}

	async _save(data, ok) {
		if (!ok || !data.access_token || !data.sub) throw new Error("登录失败");
		const user =
			(await fetchUserinfo(data.access_token).catch(() => null)) || {
				id: data.sub,
				username: data.username || "",
			};
		if (!user.id) user.id = data.sub;
		if (!user.username) user.username = data.username || "";
		const session = {
			accessToken: data.access_token,
			refreshToken: data.refresh_token || null,
			expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
			user,
		};
		this._store.setItem(this._key, JSON.stringify(session));
		return session.user;
	}
}

let jwks = { exp: 0, keys: [] };

async function loadJwks() {
	if (jwks.exp > Date.now()) return jwks.keys;
	const res = await fetch(ISSUER + "/oauth/jwks");
	const data = await res.json();
	jwks = { exp: Date.now() + 3_600_000, keys: data.keys || [] };
	return jwks.keys;
}

function bearer(input) {
	if (!input) return "";
	if (typeof input === "string") return input.replace(/^Bearer\s+/i, "");
	const header =
		typeof input.headers?.get === "function"
			? input.headers.get("authorization")
			: input.headers?.authorization;
	return String(header || "").replace(/^Bearer\s+/i, "");
}

export async function verify(input, opts) {
	const token = bearer(input);
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	let header;
	let claims;
	try {
		header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
		claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
	} catch {
		return null;
	}
	if (claims.iss !== ISSUER) return null;
	if ((claims.exp || 0) < Math.floor(Date.now() / 1000)) return null;
	if (opts?.clientId && claims.aud !== opts.clientId) return null;
	const keys = await loadJwks();
	const jwk = keys.find((k) => k.kid === header.kid) || keys[0];
	if (!jwk) return null;
	const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, [
		"verify",
	]);
	const ok = await crypto.subtle.verify(
		{ name: "ECDSA", hash: "SHA-256" },
		key,
		fromB64url(parts[2]),
		enc.encode(parts[0] + "." + parts[1]),
	);
	if (!ok) return null;
	return { id: String(claims.sub || ""), username: String(claims.username || claims.preferred_username || "") };
}

export async function userinfo(input) {
	const token = bearer(input);
	if (!token) return null;
	return fetchUserinfo(token);
}

export { ISSUER };
