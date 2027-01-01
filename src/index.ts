import { Hono } from "hono";
import { cors } from "hono/cors";
import { loadKeys } from "./jwt.ts";
import { discovery, handleAuthorize, handleToken, handleUserinfo } from "./oauth.ts";
import { handleChangePassword, handleLogin, handleRegister } from "./auth-password.ts";
import { handleMfaRecovery, handleMfaTotp } from "./mfa.ts";
import { userFromRequest, authFromRequest } from "./session.ts";
import { COOKIE, FIRST_PARTY_ORIGINS, clearCookieHeader, getCookie, json, sha256hex } from "./util.ts";
import { ensureSchema } from "./schema.ts";
import {
	handleConsole,
	handleDeletePasskey,
	handleDeleteSession,
	handleRenamePasskey,
	handleRevokeApp,
	handleRevokeOtherSessions,
} from "./console.ts";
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

app.use("/oauth/*", cors({ origin: FIRST_PARTY_ORIGINS, allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["Content-Type", "Authorization"] }));
app.use("/.well-known/*", cors({ origin: "*", allowMethods: ["GET", "OPTIONS"] }));
app.use(
	"/api/*",
	cors({
		origin: FIRST_PARTY_ORIGINS,
		credentials: true,
		allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
		allowHeaders: ["Content-Type"],
	}),
);

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/auth/me", async (c) => {
	const user = await userFromRequest(c.env.DB, c.req.raw);
	return c.json({ user });
});

app.post("/api/auth/register", (c) => handleRegister(c.req.raw, c.env.DB));
app.post("/api/auth/login", (c) => handleLogin(c.req.raw, c.env.DB));
app.post("/api/auth/mfa/totp", (c) => handleMfaTotp(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.post("/api/auth/mfa/recovery", (c) => handleMfaRecovery(c.req.raw, c.env.DB));
app.post("/api/auth/mfa/passkey/begin", (c) => handleMfaPasskeyBegin(c.req.raw, c.env.DB));
app.post("/api/auth/mfa/passkey/finish", (c) => handleMfaPasskeyFinish(c.req.raw, c.env.DB));
app.post("/api/auth/begin", (c) => handleBegin(c.req.raw, c.env.DB));
app.post("/api/auth/finish", (c) => handleFinish(c.req.raw, c.env.DB));
app.post("/api/password", async (c) => {
	const auth = await authFromRequest(c.env.DB, c.req.raw);
	if (!auth) return c.json({ error: "未登录" }, 401);
	return handleChangePassword(c.req.raw, c.env.DB, auth.user.id);
});
app.post("/api/totp/begin", (c) => handleTotpBegin(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.post("/api/totp/confirm", (c) => handleTotpConfirm(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));
app.post("/api/totp/disable", (c) => handleTotpDisable(c.req.raw, c.env.DB, c.env.JWT_PRIVATE_JWK));

app.post("/api/auth/logout", async (c) => {
	const token = getCookie(c.req.raw, COOKIE);
	if (token) {
		await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?")
			.bind(await sha256hex(token))
			.run();
	}
	return json({ ok: true }, 200, { "Set-Cookie": clearCookieHeader(c.req.url) });
});

app.get("/api/console", (c) => handleConsole(c.req.raw, c.env.DB));
app.post("/api/passkeys/begin", (c) => handleAddBegin(c.req.raw, c.env.DB));
app.post("/api/passkeys/finish", (c) => handleAddFinish(c.req.raw, c.env.DB));
app.patch("/api/passkeys/:id", (c) => handleRenamePasskey(c.req.raw, c.env.DB, c.req.param("id")));
app.delete("/api/passkeys/:id", (c) => handleDeletePasskey(c.req.raw, c.env.DB, c.req.param("id")));
app.delete("/api/sessions/:id", (c) => handleDeleteSession(c.req.raw, c.env.DB, c.req.param("id")));
app.post("/api/sessions/revoke-others", (c) => handleRevokeOtherSessions(c.req.raw, c.env.DB));
app.delete("/api/apps/:id", (c) => handleRevokeApp(c.req.raw, c.env.DB, c.req.param("id")));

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

export default {
	fetch: app.fetch,
};
