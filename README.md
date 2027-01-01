# Caelune Account

Unified Caelune identity at [account.caelune.org](https://account.caelune.org).

Sign-in is username and password. Passkeys and TOTP are optional second factors. TOTP uses a standard `otpauth://totp/` URI so Caelune Auth (or any authenticator) can import it.

Other Caelune apps sign in through OAuth 2.0 (authorization code + PKCE) or the `caelune_sid` cookie on `caelune.org`. The SPA console covers overview, security, sessions, and apps. Login lives at `/login`. Installable as a PWA (`/manifest.webmanifest`, `/sw.js`).

## Account API

JSON, cookie session (`caelune_sid`). Errors:

```json
{ "error": { "code": "invalid_credentials", "message": "用户名或密码错误" } }
```

Login / register succeed as `{ "status": "authenticated", "user": { "id", "username" } }` or `{ "status": "mfa", "ticket", "methods" }`.

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/health` | |
| POST | `/api/auth/register` | |
| POST | `/api/auth/login` | |
| POST | `/api/auth/logout` | |
| POST | `/api/auth/passkey/begin` · `/finish` | password-less accounts |
| POST | `/api/auth/mfa/totp` · `/recovery` | MFA ticket |
| POST | `/api/auth/mfa/passkey/begin` · `/finish` | MFA ticket |
| GET | `/api/me` | session snapshot |
| PATCH | `/api/me/password` | `{ current, next }` |
| POST | `/api/me/totp` | begin |
| POST | `/api/me/totp/confirm` | `{ code }` |
| DELETE | `/api/me/totp` | `{ password }` or `{ code }` |
| POST | `/api/me/passkeys/begin` · `/finish` | add |
| PATCH · DELETE | `/api/me/passkeys/:id` | |
| DELETE | `/api/me/sessions/:id` | `{ signedOut }` |
| POST | `/api/me/sessions/revoke-others` | |
| DELETE | `/api/me/apps/:id` | |

OAuth (RFC 6749 / OIDC): `GET /.well-known/openid-configuration`, `GET /oauth/authorize`, `POST /oauth/token`, `GET`/`POST /oauth/userinfo`, `GET /oauth/jwks`, `POST /oauth/revoke`. First-party client: `caelune-mail`.

## Deploy

GitHub Actions on `main` runs `cf deploy`. Do not compile on the app host. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `JWT_PRIVATE_JWK`.
