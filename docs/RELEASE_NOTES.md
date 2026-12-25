# Northframe v0.1.0 release notes

Status: **release preparation complete on `dev` (2026-12-25); the tag, GitHub
Release, `main` merge and production/demo cutover are pending final owner
approval.** Version `0.1.0`; this document is the release-notes source for the
first stable release, following the final beta `v0.1.0-beta.4`.

## Highlights since v0.1.0-beta.4

### Northframe Editor and unified authoring workspace

- **Standalone `@northframe/editor` package**: the block-aware Markdown editor
  has no Northframe business imports; hosts inject Markdown rendering, public
  template previews, uploads and theme tokens through `EditorAdapter`.
- **Unified articles and drafts workspace**: published articles and server
  drafts are edited in the same `文章` view with tabs, deep links, revisions,
  new-article-as-draft creation, promotion, private article media and deletion;
  the former standalone Editor Lab page and Vditor/Cherry Markdown/CodeMirror
  wrappers and dependencies were removed.
- **Writing and review modes**: Typora-style in-place instant editing
  (`Enter` splits, `Backspace` merges, `Escape` cancels), source, split and
  read-only preview modes, manual layout controls and responsive phone/tablet
  behaviour.
- **Lossless source editing**: block scanning keeps exact source offsets
  (including CRLF/LF and untouched whitespace), adds lossless Markdown syntax
  highlighting in source views, soft-wrapped line gutters and anchor-based
  bidirectional scroll sync.
- **Shared preview and recovery**: `@northframe/article-view` renders the same
  five template shells in the public site and admin preview; IndexedDB draft
  recovery, revision snapshots, ETag/`If-Match` conflict protection, paste/drag
  upload and private media upload are supported.

### Authentication and session security

- **TOTP MFA**: enrollment with a local dependency-free QR encoder (inline SVG,
  no external QR service), one-time recovery codes, replay/drift protection and
  disable flow.
- **WebAuthn passkeys**: passwordless sign-in, second-factor verification and
  credential management, with a built-in software-authenticator test suite.
- **Optional OIDC SSO**: authorization-code + PKCE, JWKS/RS256 verification,
  state binding, strict email/group allow-lists and fail-closed configuration;
  disabled by default.
- **Session policy**: configurable idle timeout, active-session listing and
  per-session revocation on the Account page, with multi-tab session sync.

### Statistics dashboard

- **Chart dashboard**: summary metric cards (total/average/top views), top-8
  article reading bars, content composition dual donut (article visibility +
  top-5 tag share with `其他标签`), category distribution, comment moderation
  status donut and the full per-article detail table.
- **Aggregate API**: `/api/v1/admin/stats` now also exposes category/tag
  aggregates and publication metadata for the charts; only aggregate counts are
  stored and no per-visitor data is persisted.

### Version information page

- **`#/about` console view**: shows Northframe and standalone Northframe Editor
  versions, workspace package versions, direct open-source dependencies and
  design-reference projects, licenses, roles and repository links, plus the
  current production release and attribution notes.
- **Local-only decoration**: all logo tiles are inline SVG; the page makes no
  external image or script requests and stays within the strict admin CSP.

### Public site, backup operations and repository hygiene

- **Optional public pages** (default-off in `site.yaml`): links, projects, now,
  library, resources and changelog pages, plus the about profile/social links
  with platform icons.
- **Large article saves**: oversized published-article saves use gzip request
  bodies and remain byte-exact on round trip.
- **Offsite backup helper**: `npm run backup:offsite` verifies and copies the
  latest backup and sidecar to a mounted offsite directory (destination still
  pending owner decision).
- **Console/package hygiene**: lazy-loaded admin panels, refreshed synthetic
  demo screenshots, Northframe logo/README hero, and private operational notes
  and scripts removed from the public tree.

### Release security hardening

- **Static-root isolation**: `media`, `private-media` and `admin` output roots
  fail closed when they overlap or contain the repository, storage, content,
  settings, web output or each other; defaults remain unchanged.
- **Passkey user verification**: registration, passwordless login and passkey
  MFA request `userVerification: 'required'` and reject UV-less registration or
  assertion data.
- **OIDC allow-list**: email allow-list matching requires boolean
  `email_verified: true` (missing or non-boolean values fail closed); group
  allow-listing remains independent.
- **Account re-authentication**: TOTP disable and recovery-code regeneration
  share the account-change budget of 8 current-password attempts per 15 minutes.
- **Admin request boundaries**: hostname isolation, `Cache-Control: no-store`
  and `X-Robots-Tag` run in `onRequest`, so public-host auth/admin requests
  return 404 before body parsing/validation and validation errors keep
  `no-store`.
- **Canary and CI hygiene**: the public-build canary scan parses YAML front
  matter safely, narrows same-slug exemptions to public-identical content, and
  redacts leaked fingerprints from logs; CI actions are pinned to commit SHAs.

## Verification

Release-preparation checks on `dev` (2026-12-25):

- `npm run typecheck` — passed for all workspaces.
- `npm test` — **334/334** passed (root 3, admin 48, service 145, web 97,
  content 17, editor 24).
- `npm run test:production-build` — passed: **634** public artifact files,
  13 canaries, no private/draft leaks or sourcemaps, design-preview routes and
  assets excluded.
- `npm audit --omit=dev` — known **3 low** entries from the nested
  `remark-math -> micromark-extension-math -> katex` parser dependency
  (`GHSA-238p-pmpm-9mq7`); no high or critical findings. Direct rendering uses
  `katex@0.19.1` with `trust: false`; do not apply the forced downgrade.
- Version metadata consistency is covered by the admin version-data test:
  workspace/package-lock versions, `/api/v1/health`, MCP server info, README
  badges and the version page stay aligned.
- Browser checks during the 2026-12-24/25 cycle covered the unified editor,
  statistics dashboard, auth/security flows and the `#/about` version page at
  1440×1100 (light/dark) and 390×844 with no horizontal overflow and no external
  asset requests.

## Upgrade and release operations

- Workspace versions are bumped to `0.1.0` (root, `@northframe/admin`,
  `@northframe/service`, `@northframe/web`, `@northframe/content`,
  `@northframe/ui`); `@northframe/editor` and `@northframe/article-view` remain
  `0.1.0`. `package-lock.json`, `/api/v1/health`, MCP server metadata and the
  admin version page are aligned.
- Existing `v0.1.0-beta.4` content, media, SQLite data and environment files
  need no manual migration. TOTP, passkeys, OIDC and the new optional public
  pages are additive; MCP and OIDC remain default-off.
- Final release actions still awaiting explicit owner approval:
  1. merge the release commit from `dev` into `main` and push to both remotes;
  2. create and push the annotated `v0.1.0` tag, then publish the GitHub
     Release (not a prerelease);
  3. deploy production/demo, verify `/api/v1/health` reports `0.1.0`, verify
     public/admin pages and new assets, and confirm overlay integrity;
  4. update this status line, README/Wiki current-release text and the
     operational handoff record.

## Not included / known limitations

- **MCP remains default-off** (`NORTHFRAME_MCP_ENABLED=false`); comment
  moderation and stats MCP tools remain optional follow-ups.
- The legacy VanBlog instance and data remain untouched during the observation
  period; decommissioning requires separate explicit owner approval.
- Offsite backup destination/credentials remain an owner decision; the helper
  is implemented but not configured.
- No zero-downtime deployment or multi-host release orchestration yet.
- The dynamic background remains wide-desktop only (`>= 1024px`); narrow/mobile
  verification is intentionally deferred, and reduced motion renders a static
  frame.
- Private runtime pages use a dedicated lightweight shell rather than full
  template parity; the migrated private article stays offline.
- Single-administrator authentication only; multi-user RBAC and guest-author
  collaboration remain unimplemented.
- Restoring a backup that includes SQLite requires a service restart; mutations
  are rejected with 503 until then and static output must be republished.
- Real-device iOS/Android Chinese IME and sustained typing checks for
  Northframe Editor remain follow-up validation.
