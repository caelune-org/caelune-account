# Caelune Account

Unified Caelune identity at [account.caelune.org](https://account.caelune.org).

Sign-in is username and password. Passkeys and TOTP are optional second factors. TOTP uses a standard `otpauth://totp/` URI so Caelune Auth (or any authenticator) can import it.

Other Caelune apps sign in through OAuth 2.0 (authorization code + PKCE) or the `caelune_sid` cookie on `caelune.org`. The SPA console covers overview, security, sessions, and apps. Login lives at `/login`. Installable as a PWA (`/manifest.webmanifest`, `/sw.js`).

## Endpoints

- `GET /.well-known/openid-configuration`
- `GET /oauth/authorize`
- `POST /oauth/token`
- `GET /oauth/userinfo`
- `GET /oauth/jwks`
- `POST /api/auth/register` / `login`
- `POST /api/auth/mfa/totp` / `recovery` / `passkey/begin` / `passkey/finish`
- `POST /api/auth/begin` / `finish` — legacy passkey-only accounts
- `GET /api/console` — dashboard payload
- `POST /api/password` · `POST /api/totp/begin` / `confirm` / `disable`
- `POST /api/passkeys/begin` / `finish` — add a passkey
- `PATCH` / `DELETE /api/passkeys/:id`
- `DELETE /api/sessions/:id` · `POST /api/sessions/revoke-others`
- `DELETE /api/apps/:id`

First-party client: `caelune-mail`.

## Deploy

GitHub Actions on `main` runs `cf deploy`. Do not compile on the app host. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `JWT_PRIVATE_JWK`.
