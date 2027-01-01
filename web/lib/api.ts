export class ApiError extends Error {
	status: number;
	code: string;
	constructor(message: string, status: number, code = "failed") {
		super(message);
		this.status = status;
		this.code = code;
	}
}

type ErrorBody = { error?: { code?: string; message?: string } | string };

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
	const headers = new Headers(init?.headers);
	if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}
	const res = await fetch(path, {
		credentials: "include",
		...init,
		headers,
	});
	const data = (await res.json().catch(() => ({}))) as T & ErrorBody;
	if (!res.ok) {
		const err = data.error;
		if (err && typeof err === "object") {
			throw new ApiError(err.message || "请求失败", res.status, err.code || "failed");
		}
		throw new ApiError(typeof err === "string" ? err : "请求失败", res.status);
	}
	return data;
}

export const API = {
	register: "/api/auth/register",
	login: "/api/auth/login",
	logout: "/api/auth/logout",
	passkeyBegin: "/api/auth/passkey/begin",
	passkeyFinish: "/api/auth/passkey/finish",
	mfaTotp: "/api/auth/mfa/totp",
	mfaRecovery: "/api/auth/mfa/recovery",
	mfaPasskeyBegin: "/api/auth/mfa/passkey/begin",
	mfaPasskeyFinish: "/api/auth/mfa/passkey/finish",
	me: "/api/me",
	profile: "/api/me/profile",
	picture: "/api/me/profile/picture",
	background: "/api/me/profile/background",
	password: "/api/me/password",
	totp: "/api/me/totp",
	totpConfirm: "/api/me/totp/confirm",
	passkeysBegin: "/api/me/passkeys/begin",
	passkeysFinish: "/api/me/passkeys/finish",
	passkey: (id: string) => "/api/me/passkeys/" + encodeURIComponent(id),
	session: (id: string) => "/api/me/sessions/" + encodeURIComponent(id),
	revokeOtherSessions: "/api/me/sessions/revoke-others",
	app: (id: string) => "/api/me/apps/" + encodeURIComponent(id),
	clients: "/api/me/clients",
	client: (id: string) => "/api/me/clients/" + encodeURIComponent(id),
	oauthClient: (id: string) => "/api/oauth/client/" + encodeURIComponent(id),
	consent: "/api/oauth/consent",
} as const;

export type AuthResult =
	| { status: "authenticated"; user: { id: string; username: string } }
	| { status: "mfa"; ticket: string; methods: string[] };

export type Passkey = {
	id: string;
	name: string;
	backedUp: boolean;
	createdAt: number;
	lastUsedAt: number | null;
};

export type Session = {
	id: string;
	createdAt: number;
	expiresAt: number;
	current: boolean;
	device: string;
};

export type ConnectedApp = {
	id: string;
	name: string;
	firstParty: boolean;
	connected: boolean;
	scope: string;
	connectedAt: number | null;
	expiresAt: number | null;
};

export type UserProfile = {
	name: string;
	givenName: string;
	familyName: string;
	nickname: string;
	picture: string;
	background: string;
	bio: string;
	website: string;
	email: string;
	locale: string;
	zoneinfo: string;
	birthdate: string;
	location: string;
	organization: string;
	phone: string;
	updatedAt: number;
};

export type ConsoleData = {
	user: {
		id: string;
		username: string;
		createdAt: number;
		hasPassword: boolean;
		totpEnabled: boolean;
		profile: UserProfile;
	};
	currentSessionId: string;
	passkeys: Passkey[];
	sessions: Session[];
	apps: ConnectedApp[];
};

export const APP_META: Record<string, { blurb: string; href: string }> = {
	"caelune-mail": {
		blurb: "邮件",
		href: "https://mail.caelune.org",
	},
};
