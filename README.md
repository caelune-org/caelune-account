# Caelune Account

Unified Caelune identity at [account.caelune.org](https://account.caelune.org).

Sign-in is username and password. Passkeys and TOTP are optional second factors. TOTP uses a standard `otpauth://totp/` URI so Caelune Auth (or any authenticator) can import it.

Other apps sign in through the SDK or OAuth 2.0 (authorization code + PKCE). First-party apps may also use the `caelune_sid` cookie on `caelune.org`. Console: overview, profile, security, sessions, apps, developers. Login at `/login`. PWA at `/manifest.webmanifest` and `/sw.js`.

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
| PATCH | `/api/me/profile` | name givenName familyName nickname bio website email locale zoneinfo birthdate location organization phone |
| POST · DELETE | `/api/me/profile/picture` | JPEG PNG WebP GIF 2 MB 32–2048 |
| POST · DELETE | `/api/me/profile/background` | JPEG PNG WebP GIF 4 MB 32–4096 |

Console crops and compresses images in the browser before upload (avatar 1024px / cover 1920px, WebP then JPEG).
| PATCH | `/api/me/password` | `{ current, next }` |
| POST | `/api/me/totp` | begin |
| POST | `/api/me/totp/confirm` | `{ code }` |
| DELETE | `/api/me/totp` | `{ password }` or `{ code }` |
| POST | `/api/me/passkeys/begin` · `/finish` | add |
| PATCH · DELETE | `/api/me/passkeys/:id` | |
| DELETE | `/api/me/sessions/:id` | `{ signedOut }` |
| POST | `/api/me/sessions/revoke-others` | |
| DELETE | `/api/me/apps/:id` | |
| GET · POST | `/api/me/clients` | developer apps |
| PATCH · DELETE | `/api/me/clients/:id` | |
| GET | `/api/oauth/client/:id` | consent |
| POST | `/api/oauth/consent` | `{ allow, clientId, redirectUri, state, codeChallenge }` |

SDK: `https://account.caelune.org/sdk.js`

```js
import { Caelune } from "https://account.caelune.org/sdk.js"
const user = await new Caelune("app_…").signIn()
```

```js
import { userinfo } from "https://account.caelune.org/sdk.js"
const user = await userinfo(request)
```

Userinfo (`GET`/`POST` `/oauth/userinfo`, Bearer access token) returns `sub`, `preferred_username`, and filled profile claims (`name`, `given_name`, `family_name`, `nickname`, `picture`, `background`, `bio`, `website`, `email`, `locale`, `zoneinfo`, `birthdate`, `location`, `organization`, `phone_number`, `updated_at`). Avatar and cover live in R2 (`caelune-account`, APAC) and are served at `/media/:userId/:kind/:id`.

Register the page URL as the redirect. Developer console: `/developers`.

OAuth (RFC 6749 / OIDC): `GET /.well-known/openid-configuration`, `GET /oauth/authorize`, `POST /oauth/token`, `GET`/`POST /oauth/userinfo`, `GET /oauth/jwks`, `POST /oauth/revoke`. Public clients, PKCE S256. First-party: `caelune-mail`.

## Deploy

GitHub Actions on `main` runs `cf deploy`. Do not compile on the app host. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `JWT_PRIVATE_JWK`.
