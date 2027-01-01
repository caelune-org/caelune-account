import { Hono } from "hono";
import { cors } from "hono/cors";
import { loadKeys } from "./jwt.ts";
import {
	handleCreateClient,
	handleDeleteClient,
	handleListClients,
	handleUpdateClient,
} from "./clients.ts";
import { discovery, handleAuthorize, handleClientLookup, handleConsent, handleToken, handleUserinfo } from "./oauth.ts";
import { handleChangePassword, handleLogin, handleRegister } from "./auth-password.ts";
import { handleMfaRecovery, handleMfaTotp } from "./mfa.ts";
import { COOKIE, FIRST_PARTY_ORIGINS, clearCookieHeader, getCookie, sha256hex } from "./util.ts";
import { fail, ok } from "./http.ts";
import { ensureSchema } from "./schema.ts";
import { SDK_DTS, SDK_JS } from "./sdk-static.ts";
import {
	handleConsole,
	handleDeletePasskey,
	handleDeleteSession,
	handleRenamePasskey,
	handleRevokeApp,
	handleRevokeOtherSessions,
} from "./console.ts";
import { handleDeleteMedia, handleServeMedia, handleUploadMedia } from "./media.ts";
import { handlePatchProfile } from "./profile.ts";
import { handleTotpBegin, handleTotpConfirm, handleTotpDisable } from "./totp-enroll.ts";
import {
	handleAddBegin,
	handleAddFinish,
	handleBegin,
	handleFinish,
	handleMfaPasskeyBegin,
	handleMfaPasskeyFinish,
} from "./webauthn.ts";

const app = new Hono<{ Bindings: Env }>();

app.use("*", async (c, next) => {
	await ensureSchema(c.env.DB);
	await next();
	if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/oauth/") || c.req.path.startsWith("/.well-known/")) {
		c.header("Cache-Control", "no-store");
	}
});

app.use(
	"/oauth/*",
	cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["Content-Type", "Authorization"] }),
);
app.use("/.well-known/*", cors({ origin: "*", allowMethods: ["GET", "OPTIONS"] }));
app.use("/sdk.js", cors({ origin: "*", allowMethods: ["GET", "OPTIONS"] }));
app.use("/sdk.d.ts", cors({ origin: "*", allowMethods: ["GET", "OPTIONS"] }));
app.use("/media/*", cors({ origin: "*", allowMethods: ["GET", "OPTIONS"] }));
app.use(
	"/api/*",
	cors({
		origin: FIRST_PARTY_ORIGINS,
		credentials: true,
		allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
		allowHeaders: ["Content-Type"],
	}),
);

const DOCS = "https://docs.caelune.org/account";

app.get("/docs", () => Response.redirect(DOCS, 302));
app.get("/docs/", () => Response.redirect(DOCS, 302));

app.get("/api/health", (c) => c.json({ ok: true }));

app.post("/api/auth/register", (c) => handleRegister(c.req.raw, c.env.DB));
app.post("/api/auth/login", (c) => handleLogin(c.req.raw, c.env.DB));
app.post("/api/auth/logout", async (c) => {
	const token = getCookie(c.req.raw, COOKIE);
	if (token) {
		await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?")
			.bind(await sha256hex(token))
			.run();
	}
	return ok({ ok: true }, 200, { "Set-Cookie": clearCookieHeader(c.req.url) });
});
app.post("/api/auth/passkey/begin", (c) => handleBegin(c.req.raw, c.env.DB));
app.post("/api/auth/passkey/finish", (c) => handleFinish(c.req.raw, c.env.DB));
app.post("/api/auth/mfa/totp", (c) => handleMfaTotp(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.post("/api/auth/mfa/recovery", (c) => handleMfaRecovery(c.req.raw, c.env.DB));
app.post("/api/auth/mfa/passkey/begin", (c) => handleMfaPasskeyBegin(c.req.raw, c.env.DB));
app.post("/api/auth/mfa/passkey/finish", (c) => handleMfaPasskeyFinish(c.req.raw, c.env.DB));

app.get("/api/me", (c) => handleConsole(c.req.raw, c.env.DB));
app.patch("/api/me/profile", (c) => handlePatchProfile(c.req.raw, c.env.DB, c.env.MEDIA));
app.post("/api/me/profile/picture", (c) => handleUploadMedia(c.req.raw, c.env.DB, c.env.MEDIA, "picture"));
app.delete("/api/me/profile/picture", (c) => handleDeleteMedia(c.req.raw, c.env.DB, c.env.MEDIA, "picture"));
app.post("/api/me/profile/background", (c) => handleUploadMedia(c.req.raw, c.env.DB, c.env.MEDIA, "background"));
app.delete("/api/me/profile/background", (c) => handleDeleteMedia(c.req.raw, c.env.DB, c.env.MEDIA, "background"));
app.patch("/api/me/password", (c) => handleChangePassword(c.req.raw, c.env.DB));
app.post("/api/me/totp", (c) => handleTotpBegin(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.post("/api/me/totp/confirm", (c) => handleTotpConfirm(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.delete("/api/me/totp", (c) => handleTotpDisable(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.post("/api/me/passkeys/begin", (c) => handleAddBegin(c.req.raw, c.env.DB));
app.post("/api/me/passkeys/finish", (c) => handleAddFinish(c.req.raw, c.env.DB));
app.patch("/api/me/passkeys/:id", (c) => handleRenamePasskey(c.req.raw, c.env.DB, c.req.param("id")));
app.delete("/api/me/passkeys/:id", (c) => handleDeletePasskey(c.req.raw, c.env.DB, c.req.param("id")));
app.delete("/api/me/sessions/:id", (c) => handleDeleteSession(c.req.raw, c.env.DB, c.req.param("id")));
app.post("/api/me/sessions/revoke-others", (c) => handleRevokeOtherSessions(c.req.raw, c.env.DB));
app.delete("/api/me/apps/:id", (c) => handleRevokeApp(c.req.raw, c.env.DB, c.req.param("id")));
app.get("/api/me/clients", (c) => handleListClients(c.req.raw, c.env.DB));
app.post("/api/me/clients", (c) => handleCreateClient(c.req.raw, c.env.DB));
app.patch("/api/me/clients/:id", (c) => handleUpdateClient(c.req.raw, c.env.DB, c.req.param("id")));
app.delete("/api/me/clients/:id", (c) => handleDeleteClient(c.req.raw, c.env.DB, c.req.param("id")));
app.get("/api/oauth/client/:id", (c) => handleClientLookup(c.req.raw, c.env.DB, c.req.param("id")));
app.post("/api/oauth/consent", (c) => handleConsent(c.req.raw, c.env.DB));

app.get("/media/:userId/:kind/:id", (c) =>
	handleServeMedia(c.env.MEDIA, c.req.param("userId"), c.req.param("kind"), c.req.param("id")),
);
app.get("/sdk.js", () =>
	new Response(SDK_JS, {
		headers: {
			"Access-Control-Allow-Origin": "*",
			"Cache-Control": "public, max-age=300",
			"Content-Type": "text/javascript; charset=utf-8",
		},
	}),
);
app.get("/sdk.d.ts", () =>
	new Response(SDK_DTS, {
		headers: {
			"Access-Control-Allow-Origin": "*",
			"Cache-Control": "public, max-age=300",
			"Content-Type": "text/plain; charset=utf-8",
		},
	}),
);

app.get("/.well-known/openid-configuration", (c) => c.json(discovery()));
app.get("/oauth/jwks", async (c) => {
	const keys = await loadKeys(c.env.JWT_PRIVATE_JWK);
	return c.json({ keys: [keys.publicJwk] });
});
app.get("/oauth/authorize", (c) => handleAuthorize(c.req.raw, c.env.DB));
app.post("/oauth/token", async (c) => {
	const keys = await loadKeys(c.env.JWT_PRIVATE_JWK);
	return handleToken(c.req.raw, c.env.DB, keys);
});
app.get("/oauth/userinfo", async (c) => {
	const keys = await loadKeys(c.env.JWT_PRIVATE_JWK);
	return handleUserinfo(c.req.raw, c.env.DB, keys);
});
app.post("/oauth/userinfo", async (c) => {
	const keys = await loadKeys(c.env.JWT_PRIVATE_JWK);
	return handleUserinfo(c.req.raw, c.env.DB, keys);
});
app.post("/oauth/revoke", async (c) => {
	const ct = c.req.header("content-type") ?? "";
	let token = "";
	if (ct.includes("application/json")) {
		const body = await c.req.json<{ token?: string }>();
		token = body.token ?? "";
	} else {
		const form = await c.req.formData();
		token = String(form.get("token") ?? "");
	}
	if (token) {
		await c.env.DB.prepare("DELETE FROM oauth_refresh WHERE id = ?")
			.bind(await sha256hex(token))
			.run();
	}
	return c.json({ ok: true });
});

app.notFound((c) => {
	if (c.req.path.startsWith("/api/")) return fail("not_found");
	return c.body(null, 404);
});

export default {
	fetch: app.fetch,
};
