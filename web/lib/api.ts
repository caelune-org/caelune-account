export class ApiError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
	const headers = new Headers(init?.headers);
	if (init?.body && !headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}
	const res = await fetch(path, {
		credentials: "include",
		...init,
		headers,
	});
	const data = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) throw new ApiError(data.error || `请求失败 ${res.status}`, res.status);
	return data;
}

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

export type ConsoleData = {
	user: {
		id: string;
		username: string;
		createdAt: number;
		hasPassword: boolean;
		totpEnabled: boolean;
	};
	currentSessionId: string;
	passkeys: Passkey[];
	sessions: Session[];
	apps: ConnectedApp[];
};

export const APP_META: Record<string, { blurb: string; href: string }> = {
	"caelune-mail": {
		blurb: "同一份账号打开邮箱",
		href: "https://mail.caelune.org",
	},
};
