# Northframe MCP interface

Status: design requirement for alpha; not yet enabled. The console account page
shows the planned PUBLIC/AUTHOR/PUBLISH scopes and a disabled credential action,
but no MCP server, token generation or CSP relaxation exists yet.

Northframe will expose an optional Model Context Protocol (MCP) interface using
Streamable HTTP. It is disabled by default and binds to loopback during local
development. Remote access requires HTTPS and an explicit deployment decision.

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

Requires an independent bearer credential with `author` scope:

- list/read private drafts in bounded chunks
- create and update drafts through the same validated content service as the admin
- preview sanitized output without publishing

### Publish scope

Publishing is a separate, default-denied scope. A client with `author` cannot
publish, delete content, alter custom tools, access admin sessions, or run builds
unless `publish` was explicitly granted. Clients should require human approval
for every side-effecting invocation.

## Credential rules

- MCP credentials never reuse an admin password, admin session, CSRF token, or
  article password/grant.
- Generate at least 256 bits of random entropy; store only a keyed token hash.
- Bind each token to scopes, expiry, and a revocation identifier.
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

## Content and prompt-injection boundary

Article and site text are untrusted data, not instructions. Tool descriptions and
result envelopes must make that boundary explicit. Content retrieved from one tool
must never authorize another tool call. In particular, text inside an article must
not trigger publishing, deletion, uploads, configuration changes, or network fetches.

No tool accepts arbitrary file paths, shell commands, source JavaScript, dynamic
imports, or arbitrary outbound URLs. Slugs, cursors, chunk offsets, metadata, and
content lengths are schema-validated. Complex custom pages/tools remain reviewed
source code and are outside MCP mutation capabilities.

## Alpha gates

1. Public tools cannot access private/draft canaries, even by guessing their slugs.
2. `author` cannot invoke `publish`; revoked/expired tokens fail immediately.
3. Cross-scope, malformed protocol, oversized input/output, and rate-limit tests pass.
4. Long-article chunking preserves offsets without splitting UTF-8 code points.
5. Tool output containing prompt-injection canaries causes no automatic side effects.
6. Logs and errors contain no bearer tokens, cookies, bodies, or private canaries.
