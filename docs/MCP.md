# Northframe MCP interface

Status: **M1–M3 (and the optional M4 public-media metadata read) are implemented
on the private `feature/mcp` branch; MCP remains disabled by default via
`NORTHFRAME_MCP_ENABLED=false`.** The console Account → MCP view manages
least-privilege bearer tokens, copy-once secrets, revocation, last-used metadata
and the human approval queue. When enabled, a stateless Streamable HTTP endpoint
is exposed only on `NORTHFRAME_MCP_ORIGIN` (or the admin origin when no dedicated
MCP origin is configured), never on the public static host. Comment moderation
and stats tools (M4 optional remainder) are intentionally not included. This
branch is internal-only and has not been pushed to the public GitHub repo.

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
| `media:read` | list public media metadata | uploads/deletion, private media, filesystem paths |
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
  from the public hostname; requires `NORTHFRAME_ADMIN_ORIGIN` or
  `NORTHFRAME_MCP_ORIGIN` when enabled). Token management works with a configured
  pepper even while MCP is disabled, so tokens can be pre-provisioned or revoked;
  when disabled, `/mcp` returns 404 before authentication.
- Admin endpoints (session + admin host + CSRF + rate limit):
  - `GET /api/v1/admin/mcp/tokens` — enabled/pepper status plus metadata only
  - `POST /api/v1/admin/mcp/tokens` — `{ label, scopes, expiresInDays? }`;
    returns the full secret once and metadata
  - `DELETE /api/v1/admin/mcp/tokens/:id` — immediate revocation; also
    invalidates every pending approval created by that token (and approval
    claim re-checks that the token is still unrevoked and unexpired)
  - audit actions `mcp.token.create` / `mcp.token.revoke` never include secrets
  - Account → MCP UI supports create, copy-once secret, metadata list, inline
    revoke confirmation and last-used/expiry display.
- Tests: config/kill switch, entropy/format, HMAC hash storage, expiry, revocation,
  scope validation, admin-host/CSRF boundaries, audit redaction.

### M1 — public read-only MCP (implemented on `feature/mcp`)

- Official `@modelcontextprotocol/sdk` pinned to `1.32.2`. Stateless Streamable
  HTTP endpoint is `POST /mcp` (JSON responses, GET/DELETE return 405, no session
  storage, body limit 6 MiB) on the dedicated MCP/admin host only.
- Tools: `search_posts`, `list_posts`, `get_post`, `list_taxonomy`,
  `get_site_info`. Public list/search/taxonomy/site tools return `visibility:
  public` content only (unlisted, drafts and private content are excluded; guessed
  slugs return the same not-found tool error). Cursors are bounded opaque offsets;
  article bodies use UTF-8-safe byte chunks (1024–16000 bytes, default 8000) and
  never split code points.
- Every request requires a valid Bearer token (`public:read` for public tools).
  Missing/invalid/revoked/expired tokens return 401 with `WWW-Authenticate`;
  per-token and per-IP bounded rate limits return 429 with `Retry-After`.
- Origin/Fetch-Metadata rules remain: non-browser clients may omit Origin and
  authenticate with Bearer; browsers must be same-origin on the MCP/admin host.
  No CORS headers are sent.
- Every tool result carries an explicit untrusted-data envelope/notice. Logs and
  audit metadata contain token id/label, tool name, outcome, byte counts and
  duration only—never bearer tokens, request bodies, article text or secrets.
- Tests cover kill switch, host/origin isolation, bearer/revocation, protocol
  version, Accept/Content-Type validation, candidate/private/draft/unlisted
  isolation, prompt-injection canaries, pagination/cursors, UTF-8 chunking,
  malformed offsets, media metadata, output/body limits and rate limits.

### M2 — draft authoring (implemented on `feature/mcp`)

- Tools: `list_drafts`, `get_draft`, `preview_draft` (`drafts:read`) and
  `create_draft`, `update_draft` (`drafts:write`) backed by the existing
  `writeDraft`/`readDraft` service.
- `create_draft` is create-only; `update_draft` requires the current SHA-256
  `expectedDigest` and returns structured conflict `currentDigest` on mismatch.
  Preview uses the shared sanitized Markdown renderer. No publish, delete,
  unpublish, promote, settings or arbitrary path operations are exposed.
- Draft chunks use the same UTF-8-safe chunker; audit targets contain only slugs.

### M3 — human-approved publishing (implemented on `feature/mcp`)

- Tools: `request_publish` (`publish:run`) and `request_rollback`
  (`release:rollback`, optional 12-hex releaseId or previous). They create pending
  `mcp_approvals` only and never execute builds/rollbacks directly.
- Admin APIs: `GET /api/v1/admin/mcp/approvals`,
  `POST .../approvals/:id/approve`, `POST .../approvals/:id/reject` (session +
  admin host + CSRF + rate limit). Approve atomically claims the pending,
  unexpired row (single-use) before invoking the existing fixed-argument
  `PublishManager.build()`/`rollback()`. A publish approval is marked `approved`
  immediately and transitions to `executed` or `failed` only when the background
  build actually settles; failures preserve the live release. Revoking the token
  cancels its pending approvals, and claiming re-checks token revocation/expiry.
  Approvals default to 15 minutes (max 60) and expire.
- Account → MCP console shows the approval queue (action, token label, target,
  timestamps, status) with inline execution confirmation and rejection.
- Tests cover no execution before approval, single-use/expired/duplicate claims,
  rejection, successful publish/rollback, failure preservation, scope denial and
  audit coverage without secrets.

### M4 — optional media/comments operations (partial)

Implemented on `feature/mcp`: `list_public_media` with explicit `media:read`
returns public media URL/size/modified metadata only (no private media, file
contents, references or filesystem paths). Comment moderation tools and a
read-only stats tool remain optional future additions. Never add raw file access,
backup restore, account/settings mutation, or token management to MCP.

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
