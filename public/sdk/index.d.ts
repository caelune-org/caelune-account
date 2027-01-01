export const ISSUER: "https://account.caelune.org";

export type CaeluneUser = {
	id: string;
	username: string;
	name?: string;
	givenName?: string;
	familyName?: string;
	nickname?: string;
	picture?: string;
	background?: string;
	bio?: string;
	website?: string;
	email?: string;
	locale?: string;
	zoneinfo?: string;
	birthdate?: string;
	location?: string;
	organization?: string;
	phone?: string;
	updatedAt?: number;
};

export class Caelune {
	constructor(opts: string | { clientId: string; redirectUri?: string; storage?: "local" | "session" });
	readonly clientId: string;
	readonly redirectUri: string;
	readonly token: string | null;
	readonly user: CaeluneUser | null;
	current(): Promise<CaeluneUser | null>;
	signIn(): Promise<CaeluneUser>;
	signOut(): Promise<void>;
}

export function verify(
	input: string | Request | { headers: Headers | { authorization?: string } },
	opts?: { clientId?: string },
): Promise<CaeluneUser | null>;

export function userinfo(
	input: string | Request | { headers: Headers | { authorization?: string } },
): Promise<CaeluneUser | null>;
