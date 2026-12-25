# Northframe security model

Northframe requires HTTPS on separate public and admin hostnames; do not
expose the admin service without authentication, TLS, and the documented
reverse-proxy configuration. Production currently serves Northframe
`v0.1.0-beta.4`; the prepared `v0.1.0` stable release awaits final owner
approval and cutover. The legacy VanBlog instance and data remain outside this
repository as a rollback target during the observation period.

## Security boundaries

1. **Public build input** contains public articles and public media only.
   Private and draft titles, slugs, bodies, media, and metadata must not be staged.
2. **Private rendered output** is stored outside the public web root and is served
   only after article-scoped authorization with `Cache-Control: no-store`.
3. **The authoring service** is the only component allowed to write content.
   Builds use fixed executables/arguments and cannot receive shell fragments from
   titles, slugs, filenames, or front matter.
4. **The public site** never receives administrator cookies, password hashes,
   SQLite files, source content roots, deployment secrets, or private artifacts.
5. **Markdown is data, not executable MDX.** Raw HTML is sanitized by an explicit
   allowlist. Custom tools are reviewed source code rather than admin JavaScript.

## Required authentication controls

- scrypt or Argon2id password hashing with per-password random salts
- opaque 256-bit sessions stored only as hashes, with idle and absolute expiry
- separate admin and article-grant cookies; no shared privilege
- HttpOnly, SameSite, narrow host scope, no Domain; Secure in production
- per-session CSRF token plus route-scoped Origin/Fetch-Metadata checks on every
  mutation: admin APIs accept only the admin origin with `same-origin`, public
  writes accept only the public origin
- bounded LRU rate limits: login is limited per IP, per IP/account and per
  IPv4 `/24` / IPv6 `/64` subnet with no unauthenticated global lock bucket;
  pinned global budgets remain for per-article unlock and similar flows so
  attacker keys cannot fill the table to fail closed or evict pinned counters
- exact trusted-proxy configuration; never blindly trust forwarded IP headers
- single-administrator model by design; optional TOTP MFA + one-time recovery
  codes, WebAuthn passkeys (passwordless and second factor), generic OIDC SSO
  (default-off, explicit allow-list required), configurable idle expiry and active
  session management are implemented. WebAuthn attestation statements are not
  validated (attestation is requested as `none`); OIDC login delegates second
  factor policy to the identity provider. Multi-user RBAC remains unimplemented
  (documented limitation, not a hidden claim)

## Storage and build rules

- Parameterized SQLite statements, WAL, foreign keys, busy timeout, and bounded data.
- No persistent IP/User-Agent storage for basic article view counts.
- Reject symlinks/reparse points, traversal, absolute paths, Windows ADS, and device names.
- Generate filenames server-side; verify upload magic bytes and decoded dimensions.
- Upload decode accepts JPEG/PNG/WebP/static GIF and AVIF (`heif` + `compression:
  av1`), rejects HEIC/HEVC, animated images and inputs over 12 MiB / 40 MP.
  Unknown downloads use attachment plus nosniff.
- Stage a fresh public-only input, build into an empty directory, scan for private
  canaries derived from the configured drafts/private roots plus built-in example
  sentinels, then atomically promote. Build and rollback share one single-flight
  lock; failure preserves the previous good release. Linux builds run in their
  own process group so a timeout kills child workers too.
- Backups validate sidecar SHA-256 and tar header checksums/paths/types/sizes;
  extraction hashes the actual streamed archive and all target swaps roll back
  on failure. Restored databases are staged mode 0600; mutations return 503 until
  restart applies the pending snapshot.
- Private media authorization requires an actual rendered resource URL in that
  article, not a plain-text/code substring. Public media scans include private
  articles, `content/site.yaml` assets and normalized URLs before
  orphaning/deletion. Non-raster `/media/` files are served with
  `Content-Disposition: attachment`.
- Sensitive runtime directories use 0700 and SQLite/WAL/SHM, metadata, pending
  DBs, backup archives and sidecars use 0600 (with unit `UMask=0077`).
- Never deploy browser sourcemaps or source content with production static files.

## Local configuration

Copy `.env.example` to `.env` only for local development. Never commit `.env`.
Real content and state stay under ignored `content/` and `storage/` paths.
Administrator hashes are generated interactively with
`npm run hash-password --workspace @northframe/service`. Placeholder credentials
must never be used on a public interface. `NORTHFRAME_ADMIN_ORIGIN` is mandatory
when authentication is configured and must use a different hostname from the
public site; production requires separate HTTPS public/admin hostnames. Disabling
authentication or changing environment credentials revokes existing sessions and
clears enrolled MFA factors/passkeys on startup for recovery; changing console
credentials revokes all sessions. OIDC SSO is disabled by default and requires
an explicit email or group allow-list. Token idle/absolute expiry defaults
(1440 minutes / 168 hours) and the console idle override are documented in
`docs/AUTHENTICATION.md`. Article passwords must be 12–256 characters;
administrator passwords are 16–256 characters. Public docs avoid real server
addresses, credential locations and SSH key filenames.

## Release security gates

Automated and browser tests must cover:

- private/draft canary absence in every public file, including HTML/JS/JSON/XML
- public → private rebuild removal of stale public pages and media
- unauthorized private HTML/media denial and article-scoped grant isolation
- password rotation revoking article grants
- cookie flags, session fixation, expiry, CSRF, Origin, and rate limits
- traversal, symlink/junction, MIME spoofing, SVG/HTML, and oversized uploads
- raw HTML/event handler/javascript URL XSS in public and admin previews
- malicious Mermaid/directive/math content with the renderers enabled
  (Mermaid strict mode; KaTeX MathML generated after sanitization)
- build argument injection, timeout, failure rollback, and output limits
- forged forwarding headers, SQL injection strings, and concurrent SQLite writes

Security reports should not include real article passwords, admin credentials,
session tokens, private article bodies, or server secrets.
