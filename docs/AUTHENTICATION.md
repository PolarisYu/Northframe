# Northframe administrator authentication

Status: implemented for authenticated admin access. Authenticated WebP media
upload (see `docs/MEDIA.md`), versioned drafts, published-article editing,
publish/rollback and MCP token management are enabled behind the same session,
CSRF and hostname boundaries. MCP protocol access remains disabled by default
(`NORTHFRAME_MCP_ENABLED=false`).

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
also clears a console-saved credential override. Do not reuse the local development
password for any public deployment. Production additionally requires HTTPS
`NORTHFRAME_PUBLIC_ORIGIN` / `NORTHFRAME_ADMIN_ORIGIN` and explicit proxy IP
configuration when applicable.

Public and admin origins must use different hostnames because cookies ignore
ports. Local development uses `localhost` for the public site and `127.0.0.1`
for the admin console. Production requires separate HTTPS hostnames such as
`blog.example` and `admin.example`. Authentication APIs return 404 on the public
hostname, so public pages do not receive administrator cookies. Hostname and
`no-store` checks run in a post-routing `preHandler`, using the decoded matched
route rather than raw URL prefixes. Percent-encoded auth/admin paths therefore
cannot bypass the boundary.

## Password storage

- scrypt with versioned parameters `N=32768, r=8, p=1`
- 16-byte random salt and 64-byte derived key
- constant-time derived-key comparison
- bounded work-factor parsing to avoid hostile hash resource settings
- generic login errors; password verification runs even when the username differs

No administrator plaintext password is stored in SQLite or written to application
logs. When the username/password is changed from the console, only a fresh scrypt
hash is stored in the singleton `admin_account` row.

## Console credential override

- Environment credentials (`NORTHFRAME_ADMIN_USERNAME` /
  `NORTHFRAME_ADMIN_PASSWORD_HASH`) bootstrap authentication and remain the
  recovery source.
- `PUT /api/v1/admin/account` verifies the current password, validates the new
  username/password, writes `admin_account`, revokes every session and clears the
  cookies. The user must log in again.
- A startup environment-version digest is stored in `admin_metadata`. Changing
  either environment credential clears `admin_account` on the next start, so an
  operator can always recover access from deployment configuration.
- The account page never displays the password hash and requires CSRF, the admin
  hostname and a dedicated rate limit.

## Session model

- Two independent random 256-bit tokens: an opaque session token and a CSRF token
- Only their SHA-256 hashes are stored in `admin_sessions`
- 24-hour idle expiry and 7-day absolute expiry
- Idle refresh is throttled to avoid a database write on every request
- At most five sessions are retained per administrator
- Login rotates the token; logout revokes it
- Startup checks an administrator credential-version digest. Changing the admin
  username or password hash revokes all previous sessions immediately.
- Starting with authentication disabled also revokes all sessions, preventing a
  later restart with the same credentials from resurrecting them.

Development cookies are `nf_admin` and `nf_csrf`. Production uses
`__Host-nf_admin` and `__Host-nf_csrf`.

Both use `Path=/`, `SameSite=Strict`, no `Domain`, and `Secure` in production.
The session cookie is HttpOnly; the CSRF cookie is intentionally readable by the
same-origin admin client. No session or CSRF token is stored in localStorage.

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

SameSite cookies alone are not treated as a complete CSRF defense. CORS is not
opened to compensate.

## Endpoints

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `POST /api/v1/auth/login` | Origin + bounded rate limit | Verify credentials and create both cookies |
| `GET /api/v1/auth/session` | Public response with no sensitive data | Report configured/authenticated state and current user/CSRF token |
| `POST /api/v1/auth/logout` | Session + CSRF | Revoke the current session and clear cookies |
| `GET /api/v1/admin/overview` | Valid session | Read-only capability/status information |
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

- 5 failures per account/IP key in 15 minutes
- 20 login attempts per IP in 15 minutes
- 60 login attempts per `/24` (IPv4) or `/64` (IPv6) subnet in 15 minutes
- Successful login resets those keys

There is deliberately **no unauthenticated global login bucket**: a few wrong
password requests from unrelated addresses must never be able to lock the real
administrator out of the console. Distributed brute-force cost is bounded by the
per-IP/per-subnet budgets and scrypt verification cost. Pinned global buckets
remain in place for other flows such as password-protected article unlock (per
article), where a bounded public unlock budget is required. The bounded table
uses LRU eviction instead of failing closed for unrelated keys when full.
Trusted-proxy configuration must be exact. Clients cannot set forwarding headers
to bypass limits unless the direct proxy address is explicitly trusted.

Authentication and public-view limiters have separate capacities. The IP limiter
is consumed and rejected first; only then are the subnet and account keys for
the configured administrator consumed. A blocked IP therefore cannot create
unlimited attacker-controlled username keys. Expired keys are reclaimed first;
when the bounded table is full, least-recently-used attacker keys are evicted so
unrelated traffic is not denied globally, while pinned buckets are never evicted
and retain their full budget.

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
another tab is handled correctly.

## Current verification

Automated tests cover unconfigured fail-closed behavior, bad credentials, generic
errors, rate limiting, full login/session/logout flow, cookie attributes, CSRF
rejection without side effects, idle and absolute expiry, Secure production
cookies, credential rotation, disabled-auth containment, public-host and
percent-encoded-path 404s, blocked-IP account-key containment, limiter-capacity
containment, and hashed token storage. Real local browser
login/logout and two-tab session synchronization have also been exercised.

These checks do not constitute a third-party security audit or authorize exposing
the admin service directly to the Internet.
