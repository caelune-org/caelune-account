import { b64url, enc, fromB64url } from "./util.ts";

async function wrapKey(material: string): Promise<CryptoKey> {
	const raw = await crypto.subtle.digest("SHA-256", enc.encode(`caelune-account:totp:${material}`));
	return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealSecret(material: string, plain: string): Promise<string> {
	const key = await wrapKey(material);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const packed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain));
	return `${b64url(iv)}.${b64url(packed)}`;
}

export async function openSecret(material: string, packed: string): Promise<string | null> {
	const [ivPart, dataPart] = packed.split(".");
	if (!ivPart || !dataPart) return null;
	try {
		const key = await wrapKey(material);
		const iv = fromB64url(ivPart);
		const data = fromB64url(dataPart);
		const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, data as BufferSource);
		return new TextDecoder().decode(plain);
	} catch {
		return null;
	}
}
