# Northframe alpha roadmap

The existing VanBlog instance remains the only production blog throughout these
phases. No production cutover is implied by completing a phase.

## Status snapshot — 2026-12-04

Phase 1's static vertical slice is implemented and verified. Phase 2 now includes
administrator scrypt hashes, independent hashed sessions, CSRF, login limits,
idle/absolute expiry, credential-rotation and disabled-auth revocation, separate
public/admin hostnames, bounded LRU rate limits with pinned global budgets, and
real browser-tested login/logout plus two-tab synchronization. The beta audit
hardening (route-scoped Origin isolation, transactional backups, comment/media
reference controls and publish/rollback mutex) is tracked in `docs/BETA_RELEASE.md`
and `docs/SESSION_HANDOFF.md`. An isolated editor lab has evolved from
CodeMirror 6 to Cherry 0.11.14 and now to a Vditor 4.0.1 IR prototype on `dev`:
in-place Markdown/KaTeX/Mermaid rendering, IndexedDB recovery, and a verified
96-section / 78,951-character synthetic document have passed local browser checks.
The lab is lazy-loaded and makes no server writes. Real-device validation and
Markdown round-trip fidelity remain open; article writes, upload, and publish are
still closed.

Cherry Markdown 0.11.14 was integrated and passed desktop light/dark, KaTeX,
Mermaid, sanitization, typography parity and no-CDN browser acceptance. The owner
then prioritized Typora-style line-level Instant Rendering, which Cherry Core does
not provide. A Vditor 4.0.1 IR prototype is now integrated on `dev` with
self-hosted assets, in-place Markdown/KaTeX/Mermaid rendering, long-document and
narrow-layout checks. Source fidelity now has a serializer that preserves hard line
breaks and stops task-list spacing growth; all 20 legacy VanBlog articles converge
with identical rendered text, and admin CSP blocks arbitrary remote images.
Authenticated media upload now converts images to content-addressed WebP under
`storage/media` and serves them with immutable caching. Real-device IME/keyboard,
sustained typing performance and final editor replacement remain open. Do not merge
`dev` to `main` or call the editor settled yet. See
`docs/IR_EDITOR.md`.

Update (2026-12-05): versioned draft read/write is implemented on `dev` —
SHA-256 ETag/`If-Match`, atomic writes, 409 conflicts, admin-only no-store APIs,
and a connected workbench documents panel. Staging still runs the pre-drafts
build. See `docs/DRAFTS.md`.

## Phase 1 — local static vertical slice

- Metro × NextMe home, archive, article, search, about, and custom tools pages
- Dedicated local design-lab routes for technical, editorial, research, photography, and project-log templates
- Strict YAML/content schemas and separate public/private/draft demo stores
- Restricted Markdown rendering and raw-HTML sanitization
- Public-only RSS, sitemap, metadata, and search data
- SQLite aggregate view counts with request limits and no persistent IP logs
- Baseline service security headers and origin/Host validation
- Public artifact private/draft canary scanning

## Phase 2 — authoring and publication

- Strong admin bootstrap, hashed opaque sessions, idle/absolute expiry
- Origin/Fetch-Metadata plus per-session CSRF validation on every mutation
- Vditor IR editor with mobile-first long-form, IME, offline recovery, and conflict controls
- Sanitized preview using the public rendering pipeline and revision/diff/restore support
- Versioned draft read/write with SHA-256 ETag/`If-Match`, atomic writes, 409
  conflicts, and a connected workbench documents panel is implemented on `dev`
  (after the staging checkpoint); see `docs/DRAFTS.md`
- Authenticated WebP media uploads are implemented, including listing and
  referenced-safe deletion (409 with reference locations); private media
  separation is still pending
- Fixed-argument, serialized builds with input/output limits are implemented (`docs/PUBLISH.md`)
- Fresh public-only staging, empty release output, atomic promotion, rollback are implemented; publication only ever targets Northframe's own release directory
- Authenticated dashboard for aggregate statistics is implemented (counters only, no per-visitor data)

## Phase 3 — protected articles and legacy content

- Per-article `template` selection (Metro Technical, Editorial Serif, Swiss
  Research, Photo Journal, Project Log) is implemented on `dev`; nested
  directives, GitHub-alert syntax and EXIF/lightbox galleries are still open
  (`docs/TEMPLATES.md`, `docs/DIRECTIVES.md`)
- Separate private rendered output with article-scoped opaque grants
  (implemented on `dev` as authorized runtime rendering with no-store/noindex;
  a dedicated private static build remains a later option). Password rotation
  revokes grants; private responses and media use no-store. Article-scoped
  private media delivery is implemented: separate storage plus
  `/private/<slug>/media/...` gated by a matching grant and an in-article
  reference.
- Explicit legacy directive allowlist, code highlighting, KaTeX HTML, pinned
  Mermaid SVG, tables, and sanitized raw HTML — **implemented**
- Golden fixtures and visual regression tests for every imported formula/diagram
  style — **still open**
- AST-derived heading IDs/TOC are implemented. The image pipeline now generates
  960/1600 px Photo Journal WebP derivatives; build-time content-hashed variants
  for all article images and AVIF remain open
- Read-only VanBlog snapshot importer with dry-run inventory — **implemented**
- Preserve public slugs, dates, categories, tags, aggregate views, drafts, and
  media — **partial**: views and private password remain open
- Unknown/private legacy data defaults to non-public; secrets/tokens are excluded

## Phase 4 — MCP management interface (next strategic focus)

Detailed design, permission matrix and delivery order live in `docs/MCP.md`.
MCP stays disabled by default and remains token-authenticated; it never reuses
admin sessions, cookies, CSRF or passwords.

- **M0 (implemented on private `feature/mcp` branch)**: token lifecycle
  (`mcp_tokens`, `mcp_approvals`), keyed-hash storage with deployment pepper,
  scopes, expiry/revocation, audit events, Account → MCP create-once/revoke UI,
  kill switch (`NORTHFRAME_MCP_ENABLED=false` default); not merged/public yet
- **M1 (implemented on private `feature/mcp` branch)**: official MCP SDK
  `1.32.2` pinned, stateless Streamable HTTP JSON `POST /mcp` on MCP/admin host
  only, `public:read` tools with opaque cursors, UTF-8-safe article chunking,
  per-token/IP rate limits, bearer revocation, untrusted-content envelopes and
  redacted audit/log metadata
- **M2 (implemented on private `feature/mcp` branch)**: `drafts:read` /
  `drafts:write` through the validated draft service (If-Match conflicts,
  preview sanitization, no publish/delete/settings)
- **M3 (implemented on private `feature/mcp` branch)**: human-approved
  `publish:run` / `release:rollback` requests; console approval queue, single-use
  expiring approval, existing fixed build manager only
- **M4 (partial)**: `media:read` public metadata list implemented; comments
  moderation/stats optional later; never filesystem, backup restore,
  account/settings mutation or token management
- Gates: private/draft canary isolation, scope denial, revocation/expiry, protocol
  and size limits, rate limits, no token/body in logs, prompt-injection canaries
  with zero side effects, approval gating, and audit coverage

## Phase 4.5 — authoring console (done)

The console grows from an editor plus panels into the normal place to run the
blog. Full design and acceptance criteria live in `docs/ADMIN.md`.

- **A (done)**: persistent navigation with hash routes and a read-only article
  inventory (`GET /api/v1/admin/posts`) with search, category filter and sorting
- **B (done)**: edit published posts in place, revision snapshots, unpublish/delete
  with a trash folder, metadata panel and inline publish
- **C (done)**: media library grid, multi-upload, copy Markdown, alt/caption metadata,
  orphan cleanup
- **D (done)**: `content/site.yaml` site settings edited in the console and applied
  by a rebuild; analytics remains a disabled placeholder
- **E (done)**: self-hosted comments in SQLite plus a moderation queue and a
  guestbook page
- **F (done)**: backup/restore, release history and an audit log; see `docs/ADMIN.md`

Publishing still targets only Northframe's own release directory, and VanBlog
remains untouched.

## Phase 4.6 — reliability and polish backlog (next work packages)

Ordered after the console phases; MCP is the strategic focus, with reliability
and production-readiness gates done before enabling it.

### P0 — safety and production readiness

1. **Restore drill + backup policy**: run a full restore against a disposable
   local/staging copy (content + media + pending SQLite snapshot + restart),
   add scheduled backups, retention (e.g. keep last 7), offsite copy guidance
   and maintenance-window messaging.
2. **Production cutover preparation** (owner approval required, no cutover yet):
   legacy 301 mapping verification, content/media freeze and final backup, DNS
   and Caddy rehearsal, health checks, rollback-to-VanBlog procedure, acceptance
   checklist while VanBlog stays the only production blog.
3. **MCP M0 → M1 → M2 → M3** per `docs/MCP.md`; do not enable MCP beyond
   loopback staging until token lifecycle, scopes, rate limits, audit and
   prompt-injection tests pass.

### P1 — authoring and admin experience

4. **Mobile/accessibility acceptance**: real 360/390 px iOS/Android/Via review,
   Editor Lab drawer focus trap/Escape/scroll lock, tab arrow keys, label
   semantics, remaining spacing-token/dead-CSS cleanup and forced-colors.
5. **Editor Lab maintainability**: split the ~46 KB `vditor-workbench.tsx` into
   editor lifecycle, draft/recovery hooks, header/panels/status components;
   remove unused Cherry/EditorLab files and generic class-name pollution.
6. **Trash management**: list `content/trash`, restore trashed articles, and
   permanent cleanup with explicit confirmation.
7. **Revision diff**: show line-level differences between revisions/current
   content, timeline labels, and "copy revision as draft".
8. **Comment moderation upgrades**: queue pagination/search beyond 200 items,
   optional notification (mail/webhook), spam bulk action, and signed
   server-side submit timing if needed (pending moderation remains mandatory).
9. **Taxonomy workflow**: `content/taxonomy.yaml` display aliases and a
   separate dry-run bulk rewrite tool.
10. **Private pages**: connect private runtime pages to site settings; optional
    self-hosted privacy analytics (no third-party script, CSP stays strict).

### P2 — operational hardening

11. Audit log pagination/export and failed-login events without credentials;
    document that rate limiters are process-local and reset on restart.
12. Dependency audit review and add `npm run verify:alpha` as a CI/release gate.
13. Real restore drill result and MCP gates recorded in `docs/SESSION_HANDOFF.md`.

## Phase 4.7 — lightweight collaborators and guest authors (planned)

Northframe remains a **single-owner personal blog**, not a general multi-user or
multi-tenant CMS. Collaboration is scoped to guest authors and friends whose
articles may be published on the owner's blog; it is not a second admin role.

### Boundaries

- The owner remains the only administrator and the only person who can publish,
  rollback, change site/account settings, manage backups, read audit logs, or
  access private media/drafts.
- Collaborators are content authors, not administrators. They cannot open other
  authors' drafts, moderate comments, change site settings, run shell/build
  actions, or access private/confidential stores.
- No team spaces, organization accounts, fine-grained RBAC matrix, billing or
  multi-tenant separation. Keep the model small enough to understand and audit.
- Any guest submission requires owner review before it becomes a public article;
  approved submissions still go through the normal draft/public schema and
  release pipeline. Every submission and moderation decision is audited without
  storing article bodies in audit entries.

### Phases

1. **Content model and public attribution**
   - Optional front matter `author` / `authors` fields, defaulting to the site
     author (`Polaris`) for backward compatibility.
   - Owner-managed collaborator profiles (display name, short bio, avatar,
     links, active/inactive status) stored with runtime data, not Git.
   - Public bylines, per-author archive/filter, RSS and JSON-LD `author`
     metadata; article editor lets the owner assign authors.
2. **Lightweight submission flow (off by default)**
   - Invite link or scoped contributor token/portal with expiry and immediate
     revocation, separate from admin sessions and MCP tokens.
   - Contributors can write/save only their own submission and submit it to the
     owner's review queue; no direct publish, delete, unpublish or promote.
   - Owner can edit, approve, reject or return a submission with feedback;
     approval creates/copies into the normal draft store and uses the existing
     publish/rollback workflow.
3. **Console and review experience**
   - Collaborator management panel, per-author article list and submission
     moderation queue with inline confirmations and clear audit entries.
   - VanBlog's `collaborator` page/controller in the local reference checkout can
     inform interaction details, but its broader permission model is not copied.

### Acceptance checks

- Existing articles without author metadata render/parse unchanged and default
  to the site author.
- Public pages/RSS/JSON-LD expose only intended author profiles; draft/private
  submissions never enter the public build.
- Contributor tokens are scoped, expiring, revocable and cannot reach admin APIs,
  MCP tools, other authors' work, settings, comments moderation or backups.
- Prompt/XSS/size/conflict tests pass for submission content and review actions.

## Phase 5 — alpha acceptance

- Unit, integration, artifact isolation, and browser XSS tests pass
- Build timeout/failure preserves the previous good release
- Full migrated-site link, media, RSS, sitemap, and private-content checks pass
- Backup and restore drill succeeds without production write credentials
- Desktop/mobile UI and accessibility review is accepted by the site owner
- Long-form editing passes real iOS/Android, Chinese IME, offline recovery, and conflict tests
- Multiple complete typography templates are reviewed on the same representative content
- Dependency lockfile and production configuration are reviewed

Only after all acceptance criteria are met may a separate, explicitly approved
production migration plan be prepared. Shutting down VanBlog is never automatic.
