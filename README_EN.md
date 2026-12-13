# Northframe

**A sharp, content-first publishing system.**

English · [简体中文](README.md)

Northframe is the next publishing engine behind Polari_S_tation. Its public
frontend is statically generated with Next.js, while a small private service
handles authoring and statistics. The visual language combines NextMe-inspired
whitespace and typography with Metro-inspired square corners, grids, rules, and
restrained motion.

> **Alpha released: `v0.1.0-alpha.3` (2026-12-12).** VanBlog remains the only
> production blog: it has not been restarted, replaced, or shut down; this
> release runs on the private staging network only. Future architecture and MCP
> documentation does not imply completed functionality.

## Current progress (2026-12-12, `v0.1.0-alpha.3`)

- Staging (private LAN): `https://alpha.polaristation.fun` / `https://alpha-admin.polaristation.fun`
- Repository: both `dev` and `main` contain this release; the tag is `v0.1.0-alpha.3`

### Implemented and verified

- Metro × NextMe home, archive, article, search, about, and tools pages; home and
  archive cards show a 16:9 thumbnail from the front-matter `cover` or the first
  usable body photo
- Five dedicated interactive layout previews: technical, editorial Serif,
  research, photography, and project log
- Full-screen photo gallery with previous/next controls, arrow keys, Escape,
  and page-scroll restoration
- Strict YAML and post metadata schemas with separate public/private/draft roots
- Raw-HTML allowlist sanitization and filtering of dangerous URLs and embeds
- Aggregate article views using Node's built-in SQLite, without persistent
  IP addresses or User-Agent strings
- Host, Origin, Fetch Metadata, request limits, security headers, and per-HTML
  CSP script hashes
- Public-only RSS, sitemap, search, and a single canonical article URL helper
- Administrator scrypt hashes, independent sessions, CSRF, login limits, expiry,
  credential-rotation revocation, separate public/admin hostnames, and multi-tab sync
- Admin login/logout and a capability page; media upload and versioned draft writes are enabled, publishing remains disabled
- Isolated Vditor 4.0.1 IR Editor Lab with in-place rendering, self-hosted assets,
  IndexedDB recovery, a verified 96-section document, legacy round-trip fidelity,
  a CSP that blocks remote images, adaptive single/split layout, and a mobile
  bottom toolbar
- Authenticated media upload with sharp auto-rotate, a 2560 px long-edge cap,
  WebP conversion, content-addressed storage, and immutable `/media` caching;
  Photo Journal uses 960/1600 px display derivatives to avoid repeated original
  decodes while the lightbox retains original quality;
  media listing and referenced-safe deletion (409 with reference locations when
  public posts or drafts still use the file) plus a workbench media panel
- Versioned server drafts: separate `content/drafts/`, atomic writes, SHA-256
  ETag/`If-Match`, 409 conflict protection, and admin-only no-store APIs; the
  workbench documents panel supports create/open/save, conflict reload and
  IndexedDB association recovery (`docs/DRAFTS.md`)
- The publication pipeline: strict-schema draft promotion, serialized
  fixed-argument Next.js builds with canary/design-exclusion scans, atomic
  promotion and rollback, operated from the console (`docs/PUBLISH.md`)
- Password-protected private articles with article-scoped grant cookies,
  rotation-revocation, rate-limited unlock and shared-pipeline no-store
  rendering; public→private removes the public source
- Article-scoped private media: separate storage and
  `/private/<slug>/media/...` delivery requiring a matching grant **and** an
  in-article reference, with no public route; the workbench can switch image
  ownership (`docs/PRIVATE.md`)
- Per-article layout templates: front matter `template` selects Metro Technical,
  Editorial Serif, Swiss Research, Photo Journal or Project Log; writing stays
  plain Markdown and the workbench has a template selector. Headings and TOCs
  share AST-derived anchors; Photo Journal adds grid/polaroid viewing with
  consistently spaced, left-aligned photo captions and no stand-alone
  italic-paragraph caption convention; every article image opens a shared zoom
  lightbox (`docs/TEMPLATES.md`)
- Structured writing: allowlisted `:::tip/note/info/warning/danger/success/
  details/gallery` directives rendered through the shared sanitized pipeline,
  with a structured preview in the workbench (`docs/DIRECTIVES.md`)
- Fenced-code highlighting with 192 registered grammars on public/private pages
  via `rehype-highlight + lowlight`, automatic detection for unlabelled blocks,
  sanitized output, and shared theme-token colors. The workbench preview uses 37
  common grammars to avoid downloading the full registry in the editor bundle
- Math and diagrams: `remark-math + rehype-katex` emits native MathML with no
  external font assets; Mermaid loads only on pages that contain diagrams and
  renders SVG with a source fallback
- 5 demo articles, one per layout template, demonstrate callouts, details and
  galleries as writing guidance; they ship with the public demo content
- Aggregate reading statistics in the console (no per-visitor data)
- Initial production topology: one Fastify service isolates public and admin static
  roots by Host, with a Caddy dual-hostname example, systemd unit, and env template
- Precompressed Brotli/Gzip static output with immutable hashed-asset caching;
  the production home page is about 162 KB on first load locally
- A tested build-time workaround for the Next.js 16 Windows RSC export path bug
- Restrained motion: theme crossfade, animated disclosure height, and lazy photo
  fade-in near the viewport. Gallery movement, tilt, and frame morphs preserve
  photo aspect ratio without a handoff flash; one composite clone-layer fade
  prevents photos from ghosting through each other. Transitions finish immediately
  on viewport movement; `prefers-reduced-motion` fallbacks remain intact
- Production exclusion of design-preview routes, navigation, and demo assets

Current verification results:

- 126 unit, integration, and security tests passing
- Type checking and production builds passing
- 24 static pages/endpoints in the review build and 18 in the production build
  (8 demo articles included)
- Public-artifact scans contain no private/draft canaries
- `npm audit --omit=dev` currently reports 4 low-severity transitive advisories
  from KaTeX; mitigated with `trust:false` + MathML, not a complete security
  certification

### Not yet implemented or accepted

- Long-term real-device writing experience and sustained performance observation
- Private reading-shell template parity, draft revision history/diffs, nested directives and EXIF metadata extraction
- Full visual-regression snapshots for math and Mermaid output
- VanBlog data and real-media migration
- MCP server implementation; only protocol and permission design exists
- A production DNS/traffic cutover (requires separate approval and rehearsal)

The admin application currently provides **authentication, a capability page, the
Editor Lab, media upload plus referenced-safe deletion, versioned drafts,
private articles/media, publication with rollback, and aggregate statistics**.
Publication only updates Northframe's own release directory.

The editor currently uses Vditor 4.0.1 IR: single-column instant rendering on
phones/touch devices and raw Markdown source + rendered preview on wide
desktops, with manual auto/single/split switching. Runtime assets are
self-hosted with no external CDN; IndexedDB recovery, adaptive layout and
mobile caret/toolbar handling are implemented. Formulas and Mermaid render
inside the editor through Vditor; the public site now uses KaTeX MathML and
lazy-loaded Mermaid SVG, with full visual-regression snapshots still pending. Cherry Workbench
had passed desktop acceptance earlier, but Cherry Core does not provide
Typora-style line-level Instant Rendering, so the workbench moved to Vditor IR;
Cherry and CodeMirror sources remain as unused fallbacks. See
`docs/IR_EDITOR.md`.

## Principles

- Markdown files are the source of truth for articles, drafts, and pages.
- Public posts are statically generated; no database sits on the article read path.
- Real content, drafts, credentials, sessions, and uploaded media stay out of Git.
- Private content is isolated from public build input. Deleting private files
  after a combined build is not an acceptable substitute.
- The first release has no comments, Redis, PostgreSQL, Waline, or resident Kroki.
- Security controls and tests are product features, not a pre-launch afterthought.
- The existing blog is never shut down or replaced without explicit approval.

## Workspace

- `apps/web` — static public Next.js frontend and interactive design lab
- `apps/admin` — authenticated console and Editor Lab: drafts, media, private articles, publication and statistics
- `apps/service` — Fastify static hosting, statistics, authoring APIs, private delivery and the publication pipeline
- `packages/content` — validated content schemas and Markdown loading
- `packages/ui` — shared Metro design tokens and components
- `examples/content` — synthetic public/private/draft canary fixtures
- `scripts` — build normalization and security/artifact checks

Real content belongs in `content/`; runtime state belongs in `storage/`.
Both paths are ignored by Git.

## Requirements

- Node.js 24
- npm 11 or newer

Dependencies use exact versions and a committed npm lockfile. SQLite uses the
built-in `node:sqlite` module; no native database package is required.

## Local development

```sh
npm install
npm run dev
```

Loopback endpoints:

- Public frontend: http://localhost:3000
- Design lab: http://localhost:3000/design/
- Admin login: http://127.0.0.1:5173
- Service health: http://localhost:4100/api/v1/health

Development binds to loopback. Do not expose these processes to the LAN or the
Internet during this phase.

## Design previews

Dedicated routes currently include:

- `/design/metro-technical/` — engineering prose, code, tables, TOC, and callouts
- `/design/editorial-serif/` — Serif long-form reading, quotations, and captions
- `/design/swiss-research/` — section numbering, research tables, equation and
  diagram output areas
- `/design/photo-journal/` — photography, mixed aspect ratios, EXIF, and an
  interactive gallery
- `/design/project-log/` — progress, milestones, issues, and design comparisons

Preview files use `page.preview.tsx` and `layout.preview.tsx`. Production builds
use `pageExtensions` to exclude their routes, navigation, and dedicated assets.
For a review build that explicitly includes them:

```powershell
$env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
npm run build --workspace @northframe/web
```

## Verification

```sh
npm run typecheck
npm test
npm run test:artifacts
```

Additionally:

```sh
npm run test:production-build
```

This rebuilds without design previews and verifies that their routes, navigation,
and assets are absent. Artifact checks also scan for private/draft canaries and
browser sourcemaps.

## Documentation

- `AGENTS.md` — quick entry and hard constraints for future coding agents
- `docs/SESSION_HANDOFF.md` — latest pause, verified state, and resume instructions
- `docs/DESIGN_SYSTEM.md` — shared tokens, component mapping, and UI consistency gates
- `docs/IR_EDITOR.md` — Typora-style IR prototype, verification, and acceptance gates
- `docs/PUBLISH.md` — draft promotion, scanned atomic builds, and rollback
- `docs/PRIVATE.md` — password-protected articles, scoped grants, private media
- `docs/TEMPLATES.md` — per-article layout selection and writing rules
- `docs/DIRECTIVES.md` — `:::` callouts, details and galleries
- `docs/DRAFTS.md` — versioned draft API, storage, conflict model, and workbench integration
- `docs/MEDIA.md` — upload contract, WebP pipeline, storage, and serving
- `docs/DEPLOYMENT.md` — production topology, Caddy, systemd, verification, rollback
- `docs/ALPHA_RELEASE.md` — first Alpha scope, release gate, and staging checklist
- `docs/DEVELOPMENT.md` — full technical stack, architecture, feature status,
  commands, and session-handoff guide
- `docs/ADMIN.md` — console phases, decisions, and security requirements
- `docs/AUTHENTICATION.md` — administrator setup, sessions, CSRF, and auth boundaries
- `SECURITY.md` — boundaries and alpha security gates
- `docs/ROADMAP.md` — implementation phases and cutover restrictions
- `docs/EDITING_AND_TYPOGRAPHY.md` — long-form mobile editing and layout requirements
- `docs/OPEN_SOURCE_REFERENCES.md` — reusable projects and evaluation decisions
- `docs/MCP.md` — scoped model-integration design and security gates
- `docs/KNOWN_ISSUES.md` — upstream bugs and tested workarounds

## References

- NextMe: https://github.com/hamster1963/NextMe
- Original site: https://buycoffee.top/

NextMe is cloned outside this repository as a read-only reference and is not an
npm workspace package. See `THIRD_PARTY_NOTICES.md` for attribution requirements.
