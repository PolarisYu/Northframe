# Northframe alpha roadmap

The existing VanBlog instance remains the only production blog throughout these
phases. No production cutover is implied by completing a phase.

## Status snapshot — 2026-12-04

Phase 1's static vertical slice is implemented and verified. Phase 2 now includes
administrator scrypt hashes, independent hashed sessions, CSRF, login limits,
idle/absolute expiry, credential-rotation and disabled-auth revocation, separate
public/admin hostnames, fail-closed rate-limit capacities, and real browser-tested
login/logout plus two-tab synchronization. An isolated editor lab has evolved from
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

## Phase 4 — optional MCP

- Public read-only MCP tools with bounded pagination and article chunking
- Independent author-scoped bearer credentials for draft operations
- Separate default-denied publish scope and human-approved side effects
- Protocol, scope, revocation, rate-limit, logging, and prompt-injection tests

## Phase 4.5 — authoring console (current focus)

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
- **E**: self-hosted comments in SQLite plus a moderation queue and a guestbook page
- **F**: backup/restore, release history and an audit log

Publishing still targets only Northframe's own release directory, and VanBlog
remains untouched.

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
