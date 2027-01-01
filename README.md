# Caelune Account

Unified Caelune identity at [account.caelune.org](https://account.caelune.org).

Passkeys live in this Worker's D1. Other Caelune apps sign in through OAuth 2.0 (authorization code + PKCE) or the `caelune_sid` cookie on `caelune.org`.

The SPA at `account.caelune.org` is the identity console: overview, passkeys, sessions, and authorized apps. Login lives at `/login`.

## Endpoints

- `GET /.well-known/openid-configuration`
- `GET /oauth/authorize`
- `POST /oauth/token`
- `GET /oauth/userinfo`
- `GET /oauth/jwks`
- `POST /api/auth/begin` / `finish` — WebAuthn
- `GET /api/console` — dashboard payload
- `POST /api/passkeys/begin` / `finish` — add a passkey
- `PATCH` / `DELETE /api/passkeys/:id`
- `DELETE /api/sessions/:id` · `POST /api/sessions/revoke-others`
- `DELETE /api/apps/:id`

First-party client: `caelune-mail`.

## Deploy

GitHub Actions on `main` runs `cf deploy`. Do not compile on the app host. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `JWT_PRIVATE_JWK`.
