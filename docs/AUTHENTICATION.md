# Northframe administrator authentication

Status: implemented and verified for authenticated admin access. Authenticated
WebP media upload (see `docs/MEDIA.md`), versioned drafts, published-article
editing, publish/rollback, comments, backups and MCP token management are enabled
behind the same session, CSRF and hostname boundaries. MCP protocol access remains
disabled by default (`NORTHFRAME_MCP_ENABLED=false`).

The administrator account is still a **single-owner** model. Optional TOTP MFA
with one-time recovery codes, WebAuthn passkeys (passwordless and second-factor),
generic OpenID Connect SSO (Authentik and other OIDC providers), configurable
token idle expiry and session management are implemented in the console account
page and service API.

## Local setup

Generate a password hash interactively:

```sh
npm run hash-password --workspace @northframe/service
```

The command accepts hidden terminal input only. It does not accept the password
as an argument or through a pipe, and it prints only the derived hash.

Create the ignored root `.env` and set:

```dotenv
NORTHFRAME_ADMIN_USERNAME=your-admin-name
NORTHFRAME_ADMIN_PASSWORD_HASH=scrypt$v=1,N=32768,r=8,p=1$...
NORTHFRAME_PUBLIC_ORIGIN=http://localhost:3000
NORTHFRAME_ADMIN_ORIGIN=http://127.0.0.1:5173
NORTHFRAME_TRUST_PROXY=false
```

Restart the service after changing `.env`. A changed environment username or hash
also clears a console-saved credential override and all enrolled MFA factors /
passkeys on the next start, so an operator can always recover access from
deployment configuration. Do not reuse the local development password for any
public deployment. Production additionally requires HTTPS
`NORTHFRAME_PUBLIC_ORIGIN` / `NORTHFRAME_ADMIN_ORIGIN` and explicit proxy IP
configuration when applicable.

Public and admin origins must use different hostnames because cookies ignore
ports. Production requires separate HTTPS hostnames such as `blog.example` and
`admin.example`. Authentication APIs return 404 on the public hostname, so public
pages do not receive administrator cookies. Hostname and `no-store` checks run in
a post-routing `preHandler`, using the decoded matched route rather than raw URL
prefixes. Percent-encoded auth/admin paths therefore cannot bypass the boundary.

### Session expiry and optional SSO environment variables

```dotenv
# Defaults shown. Effective idle timeout can also be changed in Account → 登录会话与过期.
NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES=1440
NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS=168

# Generic OIDC SSO (disabled by default). At least one of ALLOWED_EMAILS /
# ALLOWED_GROUPS is required when OIDC is enabled.
NORTHFRAME_OIDC_ENABLED=false
NORTHFRAME_OIDC_ISSUER=https://sso.example/application/o/northframe/
NORTHFRAME_OIDC_CLIENT_ID=northframe-admin
NORTHFRAME_OIDC_CLIENT_SECRET=...
NORTHFRAME_OIDC_LABEL=Authentik
NORTHFRAME_OIDC_SCOPES="openid profile email"
NORTHFRAME_OIDC_ALLOWED_EMAILS=owner@example.com
NORTHFRAME_OIDC_ALLOWED_GROUPS=northframe-admins
NORTHFRAME_OIDC_GROUPS_CLAIM=groups
# Optional; defaults to <NORTHFRAME_ADMIN_ORIGIN>/api/v1/auth/oidc/callback.
# Must use the configured admin origin (HTTPS in production).
NORTHFRAME_OIDC_REDIRECT_URI=
```

`NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES` must not exceed
`NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS`. In production the OIDC issuer,
discovered authorization/token/JWKS endpoints and redirect URI must be HTTPS.

### Local passkey note

Browsers require a secure context for WebAuthn and Chrome rejects an IP address
such as `127.0.0.1` as a WebAuthn RP ID. For local passkey testing use a hostname
origin, for example:

```dotenv
NORTHFRAME_PUBLIC_ORIGIN=http://127.0.0.1:3000
NORTHFRAME_ADMIN_ORIGIN=http://localhost:5173
```

Production uses real HTTPS admin hostnames, so its RP ID is the admin hostname
without a port.

## Password storage

- scrypt with versioned parameters `N=32768, r=8, p=1`
- 16-byte random salt and 64-byte derived key
- constant-time derived-key comparison
- bounded work-factor parsing to avoid hostile hash resource settings
- generic login errors; password verification runs even when the username differs

No administrator plaintext password is stored in SQLite or written to application
logs. When the username/password is changed from the console, only a fresh scrypt
hash is stored in the singleton `admin_account` row. Changing console credentials
revokes every session and deletes pending login challenges; enrolled MFA factors
remain so the new password still requires the second factor.

## Console credential override

- Environment credentials (`NORTHFRAME_ADMIN_USERNAME` /
  `NORTHFRAME_ADMIN_PASSWORD_HASH`) bootstrap authentication and remain the
  recovery source.
- `PUT /api/v1/admin/account` verifies the current password, validates the new
  username/password, writes `admin_account`, revokes every session and clears the
  cookies. The user must log in again.
- A startup environment-version digest is stored in `admin_metadata`. Changing
  either environment credential clears `admin_account`, all TOTP/recovery/passkey
  enrollments and login challenges on the next start, so an operator can always
  recover access from deployment configuration even with a lost MFA device.
- The account page never displays the password hash and requires CSRF, the admin
  hostname and a dedicated rate limit.

## MFA: TOTP and recovery codes

- **Enrollment** (`POST /api/v1/admin/account/mfa/totp/setup`, then
  `.../mfa/totp/enable`) requires an authenticated session and CSRF. Setup
  generates a 20-byte random secret encoded as base32 and returns the `otpauth://`
  URI once. The account page renders that URI as a local, dependency-free inline
  SVG QR code (`apps/admin/src/qr.ts`, versions 1–10, ECC M; no external QR
  service and CSP-safe) with the manual secret and collapsible otpauth link as
  fallbacks. Nothing is enabled until a valid 6-digit code confirms the pending
  secret.
- Confirmation generates 8 one-time recovery codes (`XXXXX-XXXXX`, base32).
  Recovery codes are displayed once, stored only as SHA-256 hashes, and consumed
  atomically; the remaining count is shown in the account security summary.
- TOTP is RFC 6238-compatible: HMAC-SHA-1, 6 digits, 30-second period. Verification
  accepts ±1 time step for clock drift. The last used time step is stored so the
  same code cannot be replayed within the window, even across fresh login
  challenges.
- When TOTP is confirmed, password login returns a 5-minute MFA challenge instead
  of setting session cookies. The challenge is stored hashed in `auth_challenges`
  with at most 5 failed attempts and can be completed with TOTP, a recovery code,
  or a registered passkey. Successful MFA resets login limiters and creates the
  session; the challenge token is deleted after use.
- Disabling TOTP or regenerating recovery codes requires the current password and
  CSRF, and shares the account-change rate limit (8 attempts per 15 minutes).
  Disabling TOTP clears all recovery codes; registered passkeys are independent
  and remain unless removed individually.
- The TOTP secret is stored in the 0600 SQLite database because HMAC verification
  needs the raw secret. It is never returned again after enrollment and never
  written to logs.

## Passkeys (WebAuthn)

- Registration (`POST /api/v1/admin/account/passkeys/options` then
  `POST /api/v1/admin/account/passkeys`) requires an authenticated session and
  CSRF. The browser creates an ES256 (P-256), RS256 or EdDSA credential with
  `attestation: "none"` and resident-key preference; the private key stays in the
  platform authenticator or password manager.
- The RP ID is the configured admin hostname and the accepted origin is the exact
  `NORTHFRAME_ADMIN_ORIGIN`. During registration the server validates
  `clientDataJSON` type/challenge/origin, RP ID hash, UP/AT flags and the COSE
  public key; attestation statement certificates/chains are intentionally not
  validated (attestation is requested as `none` and enrollment is already behind
  an authenticated session).
- Each credential stores its base64url credential ID, COSE public key, algorithm,
  signature counter, transports and a user-chosen label. Assertions validate
  `webauthn.get` client data, challenge, origin, RP ID hash, UP flag, signature
  over `authenticatorData || SHA-256(clientDataJSON)`, credential ID and signature
  counter. A nonzero counter that does not advance is rejected as a possible
  cloned authenticator; zero-counter authenticators remain supported.
- Passkey registration, passwordless login and second-factor verification all
  request `userVerification: 'required'` and reject registration/assertion data
  without the UV flag. Use password + TOTP/recovery codes if a security key cannot
  perform local user verification.
- Passwordless login: when at least one passkey exists, the login page shows
  `使用本机通行密钥登录`; `POST /api/v1/auth/passkey/options` issues a one-time
  challenge and `POST /api/v1/auth/passkey/verify` returns a normal session with
  audit method `passkey`. Passkey login counts as possession + local user
  verification and therefore satisfies MFA without a separate TOTP prompt.
- Second factor: when TOTP is enabled, passkeys can also complete the password
  challenge through `POST /api/v1/auth/mfa/passkey/options` and `.../verify`.
- WebAuthn challenges live in `auth_challenges` hashed, expire in 5 minutes, allow
  at most 5 attempts and are deleted after success. Deleting a passkey immediately
  removes it from future login options; deleting the last one hides passwordless
  login until another is registered.

## SSO via generic OpenID Connect

- Disabled by default (`NORTHFRAME_OIDC_ENABLED=false`). When enabled, the login
  card shows an SSO link styled with `NORTHFRAME_OIDC_LABEL` that starts
  `GET /api/v1/auth/oidc/start`.
- Authorization Code + PKCE (`S256`) is used. Discovery and metadata are fetched
  from `<issuer>/.well-known/openid-configuration`; the client authenticates to
  the token endpoint with `client_secret_basic` when a secret is configured, or as
  a public client with PKCE otherwise.
- `state` is stored both in the authorization URL and in the hashed DB challenge;
  that challenge is bound to an HttpOnly `SameSite=Lax` state cookie (Secure and
  `__Host-` prefixed in production) so the callback only accepts a flow started in
  the same browser. State rows expire after 10 minutes and are single-use.
- ID tokens are verified against the provider JWKS: allowed algorithms are RS256,
  ES256 and EdDSA; issuer (trailing-slash tolerant), audience containing the
  client ID, expiry/iat with 60-second skew, and nonce are checked.
  An `email_verified` claim that is present must be boolean `true`; explicit
  `false` or non-boolean values are rejected.
- Access must be explicitly allowed: at least one of
  `NORTHFRAME_OIDC_ALLOWED_EMAILS` (case-insensitive) or
  `NORTHFRAME_OIDC_ALLOWED_GROUPS` (claim name defaults to `groups`) must match the
  token claims. Matching through the email allow-list additionally requires
  `email_verified: true` (missing or non-boolean values fail closed); group-only
  allow-listing does not depend on email verification. Configuration fails closed
  when neither list is provided.
- A successful callback creates a normal admin session (method `oidc`, audited as
  `auth.login.oidc` with target `sso`) and redirects to the admin origin. Failures
  redirect to the admin origin with `?auth_error=oidc_failed` or
  `oidc_denied`; the admin UI shows a generic message and removes the query
  parameter. No error detail, token or claim is placed in the URL.
- OIDC login does not prompt for Northframe TOTP: the identity provider is
  expected to enforce its own MFA/policy, and the allow-list controls who may
  enter the console. TOTP/recovery/passkey enrollment remains available as a
  fallback password-login path.

## Session model and expiry settings

- Two independent random 256-bit tokens: an opaque session token and a CSRF token
- Only their SHA-256 hashes are stored in `admin_sessions`
- Session rows also record authentication method (`password`, `totp`, `recovery`,
  `passkey`, `oidc`) and a sanitized User-Agent string for the account session list
- Default idle expiry is 24 hours (`NORTHFRAME_ADMIN_IDLE_TIMEOUT_MINUTES=1440`);
  default absolute expiry is 7 days (`NORTHFRAME_ADMIN_ABSOLUTE_TIMEOUT_HOURS=168`)
- The account page can set the idle timeout to an integer between 5 minutes and
  `min(10080, absolute hours × 60)`, stored in `admin_metadata`
  (`admin_idle_timeout_minutes`), or reset it to the environment default. Shortening
  the timeout applies to existing sessions using their last activity timestamp.
- Absolute expiry is fixed at session creation and cannot be extended by activity.
- Idle refresh is throttled to avoid a database write on every request, and the
  effective idle deadline is always rechecked against the current policy.
- At most five sessions are retained per administrator; login rotates the token;
  logout revokes it. The account page lists active sessions (creation, last seen,
  idle/absolute expiry, method, User-Agent, current marker), can revoke individual
  sessions and can revoke all other sessions while keeping the current one.
- Startup checks an administrator credential-version digest. Changing the admin
  username or password hash revokes all previous sessions immediately.
- Starting with authentication disabled also revokes all sessions, preventing a
  later restart with the same credentials from resurrecting them.
- The admin client tracks local user activity and schedules automatic logout at
  the configured idle deadline; it also revalidates on focus/visibility changes
  and across tabs through a token-free `BroadcastChannel`.

Development cookies are `nf_admin` and `nf_csrf`. Production uses
`__Host-nf_admin` and `__Host-nf_csrf`. Both use `Path=/`, `SameSite=Strict`, no
`Domain`, and `Secure` in production. The session cookie is HttpOnly; the CSRF
cookie is intentionally readable by the same-origin admin client. No session or
CSRF token is stored in localStorage. The short-lived OIDC state cookie uses
`SameSite=Lax` because the callback is a top-level cross-site navigation; it is
HttpOnly, Secure in production and cleared on callback.

## CSRF and request validation

Every mutation first passes Host validation and route-specific Origin and
Fetch-Metadata checks. Admin API mutations (`/api/v1/auth/*`, `/api/v1/admin/*`)
only accept the exact configured `NORTHFRAME_ADMIN_ORIGIN` with
`Sec-Fetch-Site: same-origin`; the public origin (and `same-site`) is rejected.
Public write endpoints (comments, view counts, private unlock forms) only accept
the exact configured `NORTHFRAME_PUBLIC_ORIGIN` and reject cross-site/same-site
fetch metadata. Missing or mismatched Origin headers are rejected, and admin
mutations on the public hostname still return 404 without route disclosure.
Authenticated mutations additionally require `x-csrf-token` to match the hash in
the current session row. The CSRF cookie must also match, creating a
session-bound double-submit check.

MFA login challenge endpoints are unauthenticated by design but are bound to the
one-time challenge token, require the admin origin/host checks, and are rate
limited; account MFA/passkey/session mutations require the session and CSRF.

SameSite cookies alone are not treated as a complete CSRF defense. CORS is not
opened to compensate.

## Endpoints

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `POST /api/v1/auth/login` | Origin + bounded rate limit | Verify username/password; create both cookies or return an MFA challenge |
| `GET /api/v1/auth/config` | Admin hostname only | Report configured state, SSO label/enabled flag and whether passwordless passkey login is available |
| `GET /api/v1/auth/session` | Public response with no sensitive data | Report configured/authenticated state, current user/CSRF token and session idle policy |
| `POST /api/v1/auth/mfa/verify` | MFA challenge + bounded rate limit | Complete password login with TOTP or a recovery code |
| `POST /api/v1/auth/mfa/passkey/options`, `.../verify` | MFA challenge + bounded rate limit | Complete password login with a registered passkey |
| `POST /api/v1/auth/passkey/options`, `.../verify` | Origin + bounded rate limit | Passwordless passkey discovery/login |
| `GET /api/v1/auth/oidc/start` | Admin hostname, OIDC enabled | Build authorization URL + state cookie and redirect to the IdP |
| `GET /api/v1/auth/oidc/callback` | Admin hostname + state cookie | Exchange code, verify ID token/allow-list, create session and redirect |
| `POST /api/v1/auth/logout` | Session + CSRF | Revoke the current session and clear cookies |
| `GET /api/v1/admin/overview` | Valid session | Read-only capability/status information |
| `GET /api/v1/admin/account` | Session | Account summary with MCP and security/MFA/passkey/session-policy summary |
| `PUT /api/v1/admin/account` | Session + CSRF + rate limit | Change username/password (revokes all sessions) |
| `POST /api/v1/admin/account/mfa/totp/setup`, `.../enable` | Session + CSRF + rate limit | Begin/confirm TOTP enrollment; returns recovery codes once on enable |
| `POST /api/v1/admin/account/mfa/totp/disable`, `.../recovery-codes/regenerate` | Session + CSRF + current password + shared rate limit | Disable TOTP/clear recovery codes or regenerate recovery codes |
| `GET/POST/DELETE /api/v1/admin/account/passkeys[/:id]` (+ `/options`) | Session (+ CSRF on mutations) | List, register and remove WebAuthn passkeys |
| `GET/PUT/DELETE /api/v1/admin/account/sessions[/:id]`, `PUT .../session-policy`, `POST .../revoke-others` | Session (+ CSRF on mutations) | List active sessions, revoke one/others, change/reset idle timeout |
| `POST /api/v1/admin/media` | Session + CSRF + bounded rate limit | Convert an uploaded image to content-addressed WebP |
| `GET/PUT/DELETE /api/v1/admin/drafts[/:slug]` | Session (+ CSRF on mutations) + bounded write rate limit | Versioned draft read/write with `If-Match` revisions; see `docs/DRAFTS.md` |
| `POST /api/v1/admin/drafts/:slug/promote` | Session + CSRF | Validate the public schema and copy a draft into the public store |
| `GET /api/v1/admin/publish/status`, `POST .../build`, `POST .../rollback` | Session (+ CSRF on mutations) + bounded build rate limit | Scanned, atomic, rollback-capable publication; see `docs/PUBLISH.md` |
| `GET/POST /private/:slug/` | Public hostname + bounded unlock rate limit | Article-password unlock and article-scoped authorized reading |

Auth/admin responses use `Cache-Control: no-store` and
`X-Robots-Tag: noindex, nofollow, noarchive`.

The overview explicitly reports `editorWrite: true` (versioned drafts and
article editors), `mediaUpload: true`, `publish: true` (Northframe's own release
directory only), and `mcp` reflecting `NORTHFRAME_MCP_ENABLED` (`false` by
default). These checks exercise the authentication boundary; production
deployment itself follows `docs/DEPLOYMENT.md`.

## Rate limits

In-memory bounded limiters apply per IP, per IP/subnet and per IP/account keys:

- Password login: 5 failures per account/IP key in 15 minutes; 20 login attempts
  per IP; 60 per `/24` (IPv4) or `/64` (IPv6) subnet; successful completion resets
  those keys
- MFA verification: 20 attempts per IP and 10 per IP/account in 15 minutes, plus
  at most 5 failed attempts per individual challenge (then the challenge is
  deleted)
- Passkey MFA options/verify: 20 per IP; passkey login options/verify: 30 per IP;
  passkey registration options: 20 per session in 15 minutes
- TOTP setup/enable: 10 per session in 15 minutes; OIDC start/callback: 30 per IP
  in 15 minutes
- Unauthenticated WebAuthn challenges expire after 5 minutes and are single-use

There is deliberately **no unauthenticated global login bucket**: a few wrong
password requests from unrelated addresses must never be able to lock the real
administrator out of the console. Distributed brute-force cost is bounded by the
per-IP/per-subnet budgets plus scrypt verification and challenge budgets. Pinned
global buckets remain in place for other flows such as password-protected article
unlock (per article), where a bounded public unlock budget is required. The
bounded table uses LRU eviction instead of failing closed for unrelated keys when
full. Trusted-proxy configuration must be exact. Clients cannot set forwarding
headers to bypass limits unless the direct proxy address is explicitly trusted.

Authentication and public-view limiters have separate capacities. The IP limiter
is consumed and rejected first; only then are the subnet and account keys for the
configured administrator consumed. A blocked IP therefore cannot create
unlimited attacker-controlled username keys. Expired keys are reclaimed first;
when the bounded table is full, least-recently-used attacker keys are evicted so
unrelated traffic is not denied globally, while pinned buckets are never evicted
and retain their full budget.

## Audit events

Successful authentication and security changes record actor/action/target/time
(no request bodies or credentials): `auth.login`, `auth.login.mfa`,
`auth.login.passkey`, `auth.login.oidc`, `auth.logout`, `account.update`,
`account.mfa.totp.enable`, `account.mfa.totp.disable`,
`account.mfa.recovery.regenerate`, `account.passkey.add`,
`account.passkey.remove`, `account.session_policy`, `account.session.revoke` and
`account.session.revoke_others`.

## Article grants (reader side)

Password-protected articles use independent `nf_grant_<slug>` cookies that are
unrelated to administrator sessions: opaque 256-bit tokens stored as SHA-256
hashes in `article_grants`, HttpOnly, SameSite=Strict, `Path=/private/<slug>`,
Secure in production, 24-hour expiry. Each grant is bound to the article's
password version, so rotating the password revokes it. No administrator
privilege is derived from an article grant. See `docs/PRIVATE.md`.

## Client session lifecycle

A confirmed 401 returns the admin UI to the login view. A CSRF 403 triggers a
session refresh rather than leaving stale state. Focus/visibility changes and a
token-free `BroadcastChannel` notification revalidate the current user and CSRF
token across tabs. The listener stays mounted for the entire application
lifecycle, including logged-out states, so a logout followed by a new login in
another tab is handled correctly. Local activity events reset an idle timer; when
the effective idle deadline is reached the client calls logout and returns to the
login screen with an inactivity message.

## Current verification

Automated tests cover unconfigured fail-closed behavior, bad credentials, generic
errors, rate limiting, full login/session/logout flow, cookie attributes, CSRF
rejection without side effects, idle and absolute expiry, Secure production
cookies, credential rotation, disabled-auth containment, public-host and
percent-encoded-path 404s, blocked-IP account-key containment, limiter-capacity
containment and hashed token storage.

Additional 2026-12-24 coverage: RFC 6238 TOTP vectors and drift/replay handling;
TOTP enrollment, MFA challenge, wrong-code/attempt cap, one-time recovery codes,
regeneration/disable password checks; configurable idle policy and session
list/revoke/revoke-others; software-authenticator WebAuthn registration, wrong
challenge, passwordless login, replay, counter regression, passkey MFA and
deletion; OIDC authorization-code + PKCE end-to-end against a mock provider
(discovery, JWKS/RS256 ID token, state cookie binding, allow-list rejection,
cancelled callback, missing cookie) plus fail-closed configuration validation.
Manual local Chrome testing used a CDP virtual authenticator on
`http://localhost:5173` to register and use a passkey, enroll TOTP, save recovery
codes, change idle timeout, complete password + recovery-code login, and verify
390×844 mobile layout with no horizontal overflow or runtime errors.
TOTP enrollment was rechecked in local Chrome: the account page rendered the
inline SVG QR code, OpenCV's `QRCodeDetector` decoded the screenshot back to the
exact `otpauth://` URI, and entering a derived 6-digit code enabled MFA and
returned 8 recovery codes. Unit tests additionally assert deterministic QR
matrices for versions 8 and 10 and fail-closed behavior for oversized payloads.

These checks do not constitute a third-party security audit or authorize exposing
the admin service directly to the Internet.
