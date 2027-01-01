# Caelune Account

Identity for Caelune apps. Issuer: [https://account.caelune.org](https://account.caelune.org).

Public documentation: [https://account.caelune.org/docs](https://account.caelune.org/docs)

Free to use. Register an app in the [developer console](https://account.caelune.org/developers). Clients are public PKCE apps. There is no client secret.

## Integrate

Browser:

```js
import { Caelune } from "https://account.caelune.org/sdk.js"

const account = new Caelune("app_…")
const user = await account.signIn()
```

Register the exact page URL as a redirect URI. `signIn()` sends the user to Account, then exchanges the code and returns the profile.

Server (access token on the request):

```js
import { userinfo } from "https://account.caelune.org/sdk.js"

const user = await userinfo(request)
```

Types: [https://account.caelune.org/sdk.d.ts](https://account.caelune.org/sdk.d.ts)

## Discovery

OpenID configuration:

[https://account.caelune.org/.well-known/openid-configuration](https://account.caelune.org/.well-known/openid-configuration)

| Endpoint | Method | Notes |
| --- | --- | --- |
| `/oauth/authorize` | GET | Authorization code, PKCE S256 |
| `/oauth/token` | POST | `authorization_code` or `refresh_token` |
| `/oauth/userinfo` | GET, POST | Bearer access token |
| `/oauth/jwks` | GET | ES256 public key |
| `/oauth/revoke` | POST | Refresh token |
| `/sdk.js` | GET | Browser and server SDK |
| `/media/:userId/:kind/:id` | GET | Avatar or cover image |

OAuth routes allow CORS `*`. Token and revoke accept `application/json` or `application/x-www-form-urlencoded`.

## Register an app

1. Create an Account user.
2. Open [Developers](https://account.caelune.org/developers).
3. Set a name and one redirect URI.
4. Use the issued `client_id` (`app_…`).

Rules:

- Public clients only. `token_endpoint_auth_methods_supported` is `none`.
- PKCE `S256` is required. Plain PKCE is rejected.
- HTTPS redirect URIs. `http` is allowed for `localhost`, `127.0.0.1`, and `::1`.
- No hash, username, or password in the URI. Match the registered value exactly.
- Up to 8 redirect URIs and 20 apps per user.
- First-party client `caelune-mail` skips the consent screen. Third-party apps show consent until the user authorizes them.

## Authorization

```
GET /oauth/authorize
  ?client_id=app_…
  &redirect_uri=https://example.com/app
  &response_type=code
  &scope=openid%20profile
  &state=…
  &code_challenge=…
  &code_challenge_method=S256
  &nonce=…   (optional)
```

`response_type` must be `code`. `code_challenge` is the Base64URL SHA-256 of the verifier.

If the user has no session, Account redirects to login and then back to this URL. After consent (when required), Account redirects to `redirect_uri` with `code` and `state`. Codes last 10 minutes and can be used once.

Error redirects use `error` and `state` (`unsupported_response_type`, `invalid_request`, `access_denied`). Unknown clients and bad redirect URIs return JSON `400` instead of redirecting.

## Token

```
POST /oauth/token
Content-Type: application/json
```

Authorization code:

```json
{
  "grant_type": "authorization_code",
  "code": "…",
  "redirect_uri": "https://example.com/app",
  "client_id": "app_…",
  "code_verifier": "…"
}
```

Refresh (rotating; the previous refresh token is invalidated):

```json
{
  "grant_type": "refresh_token",
  "refresh_token": "…",
  "client_id": "app_…"
}
```

Success:

```json
{
  "token_type": "Bearer",
  "access_token": "…",
  "refresh_token": "…",
  "expires_in": 3600,
  "scope": "openid profile",
  "id_token": "…",
  "sub": "…",
  "username": "…"
}
```

Access tokens and ID tokens are ES256 JWTs. `iss` is `https://account.caelune.org`. `aud` is the `client_id`. Access tokens last 1 hour. Refresh tokens last 30 days.

Verify JWTs with [JWKS](https://account.caelune.org/oauth/jwks). Claims include `sub`, `preferred_username`, `username`, `scope`, `iat`, `exp`, and `nonce` when it was requested.

Revoke a refresh token:

```
POST /oauth/revoke
{ "token": "…" }
```

OAuth errors are RFC-shaped JSON: `{ "error": "invalid_grant" }`.

## Userinfo

```
GET /oauth/userinfo
Authorization: Bearer ACCESS_TOKEN
```

POST is accepted with the same header. Empty claims are omitted.

Always present:

| Claim | Meaning |
| --- | --- |
| `sub` | User id |
| `preferred_username` | Username |
| `username` | Same as `preferred_username` |

With scope `profile`:

| Claim | Source |
| --- | --- |
| `name` | Display name, or username if empty |
| `given_name` | Given name |
| `family_name` | Family name |
| `nickname` | Nickname |
| `picture` | Avatar URL |
| `background` | Cover image URL |
| `bio` | Bio |
| `website` | Website |
| `email` | Email the user entered |
| `locale` | Locale |
| `zoneinfo` | Time zone |
| `birthdate` | `YYYY-MM-DD` |
| `location` | Location |
| `organization` | Organization |
| `phone_number` | Phone |
| `updated_at` | Unix seconds |

`openid` is always included. Unknown scopes are dropped. Email is not verified by Account.

SDK `userinfo` / `signIn` map those claims to camelCase (`givenName`, `phone`, `updatedAt`, …).

## SDK

```js
import { Caelune, userinfo, verify, ISSUER } from "https://account.caelune.org/sdk.js"
```

| API | Use |
| --- | --- |
| `new Caelune(clientId)` | Browser client. Redirect URI defaults to the current path |
| `new Caelune({ clientId, redirectUri, storage })` | `storage` is `local` (default) or `session` |
| `signIn()` | Start PKCE login or return the stored user |
| `current()` | Finish a redirect, refresh if needed, or return null |
| `signOut()` | Drop the session and revoke the refresh token |
| `token` / `user` | Last stored access token and user |
| `userinfo(request)` | Load userinfo with a Bearer token |
| `verify(input, { clientId })` | Check JWT signature and `aud` locally (no profile claims) |

`current()` must run on the redirect page so the `code` query is consumed.

## Images

Users crop and compress photos in the console, then upload to R2 (APAC). Public URLs:

`https://account.caelune.org/media/{userId}/{picture|background}/{id}`

| Kind | Formats | Max size | Pixels |
| --- | --- | --- | --- |
| `picture` | JPEG PNG WebP GIF | 2 MiB | 32–2048 |
| `background` | JPEG PNG WebP GIF | 4 MiB | 32–4096 |

Uploads are session-authenticated (`POST` / `DELETE` `/api/me/profile/picture` and `/background`). Third parties should read `picture` and `background` from userinfo, not call those paths.

## Console API

Cookie `caelune_sid` on `caelune.org`, `HttpOnly`, 30 days. CORS is limited to `account.caelune.org`, `caelune.org`, and `mail.caelune.org`. Third-party sites cannot use this API; use OAuth.

JSON errors:

```json
{ "error": { "code": "invalid_credentials", "message": "用户名或密码错误" } }
```

Login and register return `{ "status": "authenticated", "user": { "id", "username" } }` or `{ "status": "mfa", "ticket", "methods" }`.

| Method | Path |
| --- | --- |
| GET | `/api/health` |
| POST | `/api/auth/register` |
| POST | `/api/auth/login` |
| POST | `/api/auth/logout` |
| POST | `/api/auth/passkey/begin` · `/finish` |
| POST | `/api/auth/mfa/totp` · `/recovery` · `/passkey/begin` · `/finish` |
| GET | `/api/me` |
| PATCH | `/api/me/profile` |
| POST · DELETE | `/api/me/profile/picture` · `/background` |
| PATCH | `/api/me/password` |
| POST · DELETE | `/api/me/totp` |
| POST | `/api/me/totp/confirm` |
| POST · PATCH · DELETE | `/api/me/passkeys…` |
| DELETE | `/api/me/sessions/:id` |
| POST | `/api/me/sessions/revoke-others` |
| DELETE | `/api/me/apps/:id` |
| GET · POST · PATCH · DELETE | `/api/me/clients` |
| GET | `/api/oauth/client/:id` |
| POST | `/api/oauth/consent` |

Username: 3–32 characters, `[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}`. Password: 8–128 characters. Optional TOTP (`otpauth://totp/`, SHA-1, 6 digits, 30s) and passkeys (WebAuthn, rpId `caelune.org`) as second factors.

## Limits

- Register 20 requests per hour per IP, login 30, image upload 12
- Authorization code 10 minutes, one use
- Access token 1 hour
- Refresh token 30 days, rotated on use
- Sign-in challenge 5 minutes

## Deploy

GitHub Actions on `main` runs `cf deploy`. Do not compile on the app host. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `JWT_PRIVATE_JWK`.
