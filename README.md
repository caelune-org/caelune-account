# Caelune Account

Unified Caelune identity at [account.caelune.org](https://account.caelune.org).

Passkeys live in this Worker's D1. Other Caelune apps sign in through OAuth 2.0 (authorization code + PKCE) or the `caelune_sid` cookie on `caelune.org`.

## Endpoints

- `GET /.well-known/openid-configuration`
- `GET /oauth/authorize`
- `POST /oauth/token`
- `GET /oauth/userinfo`
- `GET /oauth/jwks`
- `POST /api/auth/begin` / `finish` — WebAuthn

First-party client: `caelune-mail`.

## Deploy

GitHub Actions on `main` runs `cf deploy`. Do not compile on the app host. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `JWT_PRIVATE_JWK`.
