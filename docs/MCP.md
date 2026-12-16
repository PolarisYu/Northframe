# Northframe MCP interface

Status: **M0 foundations/token lifecycle implemented on the private `feature/mcp`
branch; MCP protocol remains disabled until M1.** The console Account → MCP view
now creates least-privilege bearer tokens, shows the secret once, lists metadata
and revokes immediately when `NORTHFRAME_MCP_TOKEN_PEPPER` is configured. No MCP
Streamable HTTP endpoint, tool, approval execution or CSP relaxation is enabled
yet. Implementation must follow the phased plan and permission model below.

Northframe will expose an optional Model Context Protocol (MCP) interface using
Streamable HTTP. It is disabled by default and binds to loopback during local
development. Remote access requires HTTPS and an explicit deployment decision.
MCP is for trusted owner-controlled clients; it is not a public unauthenticated
API and never reuses browser admin sessions.

## Capability tiers

### Public read-only

- `search_posts` — search public titles, summaries, categories, and tags
- `list_posts` — cursor-paginated public metadata, never bodies by default
- `get_post` — retrieve one public article in bounded chunks
- `list_taxonomy` — list public categories and tags
- `get_site_info` — public site title, description, and content statistics

These tools cannot retrieve private/draft titles, slugs, metadata, media, bodies,
statistics detail, configuration, filesystem paths, or build output.

### Author scope

Requires an independent bearer credential with `author` scope (implemented as
atomic scopes `drafts:read` / `drafts:write`):

- list/read private drafts in bounded chunks
- create and update drafts through the same validated content service as the admin
- preview sanitized output without publishing

### Publish scope

Publishing is a separate, default-denied scope (`publish:run`; rollback uses a
separate `release:rollback`). A client with `author` cannot publish, delete
content, alter custom tools, access admin sessions, or run builds unless that
scope was explicitly granted. Side-effecting publish/rollback calls require a
separate human approval step in the console (see M3).

## Credential rules

- MCP credentials never reuse an admin password, admin session, CSRF token, or
  article password/grant.
- Generate at least 256 bits of random entropy; store only a keyed token hash
  (HMAC-SHA-256 with a deployment pepper, e.g. `NORTHFRAME_MCP_TOKEN_PEPPER`).
- Token format includes a non-secret lookup id; the secret is shown once at
  creation and can never be recovered from the database.
- Bind each token to atomic scopes, expiry (default 30 days, maximum 90), and a
  revocation identifier. Revocation takes effect immediately.
- Do not log Authorization headers, request bodies, article passwords, or tokens.
- Apply bounded per-token and per-IP rate limits, request-body limits, and output caps.

## Protocol and transport rules

- Use the official MCP TypeScript SDK at a pinned, reviewed version.
- Negotiate and validate `MCP-Protocol-Version`; do not invent a protocol version.
- Prefer a bounded stateless Streamable HTTP deployment for the first read-only slice.
- Keep Host/Origin/Fetch-Metadata validation. Non-browser clients authenticate with
  Authorization and protocol headers rather than browser cookies.
- Do not enable permissive CORS. Browser access is not an alpha requirement.
- Return protocol errors without stack traces, filesystem paths, SQL, or secrets.
- Expose MCP on a dedicated configured hostname (or the admin hostname), never on
  the public static content hostname, and keep it behind HTTPS in production.
- Log only redacted metadata: token id, tool name, outcome, byte counts and
  duration; never raw headers, bodies or retrieved article text.

## Content and prompt-injection boundary

Article and site text are untrusted data, not instructions. Tool descriptions and
result envelopes must make that boundary explicit. Content retrieved from one tool
must never authorize another tool call. In particular, text inside an article must
not trigger publishing, deletion, uploads, configuration changes, or network fetches.

No tool accepts arbitrary file paths, shell commands, source JavaScript, dynamic
imports, or arbitrary outbound URLs. Slugs, cursors, chunk offsets, metadata, and
content lengths are schema-validated. Complex custom pages/tools remain reviewed
source code and are outside MCP mutation capabilities.

## Strict permission model

All access is deny-by-default. Each token stores a set of explicit atomic scopes;
a tool checks the required scope before reading any resource.

| Scope | Allows | Explicitly denies |
| --- | --- | --- |
| `public:read` | public search/list/get/taxonomy/site info | drafts, private content, media, admin data, stats detail, settings, backups, audit, tokens |
| `drafts:read` | list/read drafts and revisions in bounded chunks | public mutation, publishing, deleting public posts |
| `drafts:write` | create/update drafts through validated services | publishing, unpublishing/deleting public posts, site settings |
| `media:read` (future) | list public media metadata and references | uploads/deletion, private media, filesystem paths |
| `publish:run` | request a publish build after console approval | arbitrary shell/parameters, rollback, settings/account changes |
| `release:rollback` | request rollback after console approval | arbitrary release paths, deleting backups/releases |
| `tokens:manage` (never granted to MCP tokens) | admin-only token lifecycle | — |

Hard rules:

1. No MCP token can manage tokens, run shell commands, read `.env`, read session
   cookies, read `storage/` paths, restore backups, change account credentials or
   access the audit log (an admin-only web route, not an MCP tool).
2. `drafts:write` cannot publish, delete public articles, unpublish, promote, or
   change `content/site.yaml`.
3. Publish/rollback requests from MCP create a pending approval item; the build or
   rollback only runs after the owner approves it in the console (or supplies a
   short-lived single-use approval code). Approval expires quickly and is audited.
4. Every tool has explicit input/output schemas and absolute caps: page size,
   chunk size, body bytes, output bytes, timeout, and per-token/per-IP rate limits.
5. Every token has a label, creator, created/expiry/last-used timestamps, scopes,
   and revoked flag. The console shows the token secret once at creation only.
6. Admin UI for tokens lives in Account → MCP: create with least-privilege scopes
   and expiry, copy-once secret, revoke immediately, view last used/audit events.
7. Mutating tools always write the existing audit log (`actor` = token id/label,
   action = tool name, target = slug/id, never bodies/passwords/secrets).
8. Private/draft content is isolated in storage and never appears in public tools,
   even if a caller guesses a slug or supplies crafted cursors.
9. HTTPS + Host allowlist + strict Origin/Fetch-Metadata rules remain. No wildcard
   CORS, no cookie/CSRF-based MCP auth, no browser admin session reuse.
10. Kill switch: `NORTHFRAME_MCP_ENABLED=false` by default; when disabled every
    MCP route returns 404 and token management endpoints remain admin-only.

## Implementation plan

### M0 — foundations and token lifecycle (implemented on `feature/mcp`)

- `mcp_tokens` and `mcp_approvals` tables created (no plaintext token storage;
  token material is `nfmcp_<lookup-id>_<256-bit secret>` and only HMAC-SHA-256
  keyed by `NORTHFRAME_MCP_TOKEN_PEPPER` is stored).
- Server config: `NORTHFRAME_MCP_ENABLED` (default false),
  `NORTHFRAME_MCP_TOKEN_PEPPER` (required and 32–512 chars when enabled),
  optional dedicated `NORTHFRAME_MCP_ORIGIN` (HTTPS in production, must differ
  from the public hostname). Token management works with a configured pepper even
  while MCP is disabled, so tokens can be pre-provisioned or revoked; protocol
  routes remain disabled/absent until M1.
- Admin endpoints (session + admin host + CSRF + rate limit):
  - `GET /api/v1/admin/mcp/tokens` — enabled/pepper status plus metadata only
  - `POST /api/v1/admin/mcp/tokens` — `{ label, scopes, expiresInDays? }`;
    returns the full secret once and metadata
  - `DELETE /api/v1/admin/mcp/tokens/:id` — immediate revocation
  - audit actions `mcp.token.create` / `mcp.token.revoke` never include secrets
  - Account → MCP UI supports create, copy-once secret, metadata list, inline
    revoke confirmation and last-used/expiry display.
- Tests: config/kill switch, entropy/format, HMAC hash storage, expiry, revocation,
  scope validation, admin-host/CSRF boundaries, audit redaction.

### M1 — public read-only MCP (first release)

- Pin the official MCP TypeScript SDK and add a bounded stateless Streamable HTTP
  endpoint on the MCP/admin host only.
- Implement `search_posts`, `list_posts`, `get_post`, `list_taxonomy`,
  `get_site_info` with cursor pagination and UTF-8-safe article chunking.
- Require a `public:read` bearer token even for public content so every caller is
  identified, rate-limited and auditable. No tokenless MCP endpoint is enabled.
- Tests: private/draft canary isolation, guessed slugs, malformed protocol,
  oversized input/output, rate limits, no secret in logs/errors.

### M2 — draft authoring

- Add `drafts:read` / `drafts:write` tools through the existing draft service:
  list/open/create/update/save with SHA-256 `If-Match`, conflict responses, size
  limits and structured validation errors.
- Reuse the same content schema checks as the admin API; never accept arbitrary
  paths or raw filesystem operations.
- Tests: conflict handling, scope denial, prompt-injection canaries producing no
  side effects, chunk boundaries, output caps, audit records without bodies.

### M3 — human-approved publishing

- Add `publish:run` and `release:rollback` request tools that create approvals.
- Console approval queue shows requested action, token label, target/title and
  timestamp; owner approves or rejects. Execution runs the existing fixed-argument
  publish manager/rollback only after approval; approval is single-use and expires.
- Tests: approval required, expiry/single-use, no shell/parameter injection,
  build/rollback failure leaves live release unchanged, audit coverage.

### M4 — optional media/comments operations

Only after M1–M3 pass review: consider `media:read` metadata, comment moderation
tools with explicit scopes, or a separate read-only stats tool. Never add raw file
access, backup restore, account/settings mutation, or token management to MCP.

## Alpha gates

1. Public tools cannot access private/draft canaries, even by guessing their slugs.
2. `author` cannot invoke `publish`; revoked/expired tokens fail immediately.
3. Cross-scope, malformed protocol, oversized input/output, and rate-limit tests pass.
4. Long-article chunking preserves offsets without splitting UTF-8 code points.
5. Tool output containing prompt-injection canaries causes no automatic side effects.
6. Logs and errors contain no bearer tokens, cookies, bodies, or private canaries.
7. Publish/rollback cannot execute without an explicit, single-use owner approval.
8. Account → MCP token UI never reveals a stored secret after creation and
   revocation takes effect on the next request.
