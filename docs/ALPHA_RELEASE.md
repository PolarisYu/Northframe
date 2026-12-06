# Alpha release checklist

Status: **released as `v0.1.0-alpha.2` on 2026-12-06.** `main` was fast-forwarded
from `dev` and the annotated tag points at the release commit. Staging runs the
release build. `v0.1.0-alpha.1` contained a precompression/CSP hydration bug;
alpha.2 fixes it.

## Scope of the first Alpha

Implemented and verified on `dev` and staging:

- Static public frontend: home, archive, article pages, search, about, tools,
  RSS, sitemap, and five design previews (review build only)
- Five per-article layout templates with demo articles for each
  (`docs/TEMPLATES.md`)
- Structured `:::` callouts, details and galleries with a sanitized shared
  renderer (`docs/DIRECTIVES.md`)
- Admin authentication, CSRF, sessions, rate limits and public/admin hostname
  isolation
- Vditor IR editor with adaptive single/split layout, fidelity serializer,
  mobile caret/toolbars, self-hosted assets and a structured preview
- Versioned server drafts with ETag/`If-Match`, conflicts and recovery
  (`docs/DRAFTS.md`)
- Authenticated WebP media upload, listing, referenced-safe deletion
  (`docs/MEDIA.md`)
- Password-protected private articles and article-scoped private media
  (`docs/PRIVATE.md`)
- Scanned, atomic publication builds with rollback (`docs/PUBLISH.md`)
- Aggregate reading statistics in the console
- Production topology: Caddy dual hostname, systemd unit, precompressed static
  assets, Host-isolated admin build

Not included, and must not be implied in release notes:

- VanBlog data/media migration and any production cutover
- MCP server (design only)
- Private reading-shell template parity and grant administration UI
- Nested directives, GitHub-alert syntax, EXIF/lightbox galleries
- Zero-downtime deploys or multi-host release orchestration

## Version

```text
v0.1.0-alpha.2
```

Created 2026-12-06 after owner approval; `main` contains the same commit.

## Release gate — current result

```sh
npm ci
npm run verify:alpha
```

Last run (2026-12-06): **passed**.

- typecheck: pass
- tests: **108/108** (40 admin, 51 service, 11 web, 5 content, 1 script)
- production build: review 24 static pages/endpoints, production 18
- artifact isolation: 195 files, no private/draft canaries or sourcemaps
- design-preview exclusion: pass
- `npm audit --omit=dev`: **0 known vulnerabilities**

## Staging verification (2026-12-06)

Over real HTTPS (via LAN/Tailscale; local DNS resolution is a client issue):

- public/admin 200; admin APIs and draft APIs 404 on the public host; admin
  HTML no-store; hashed assets immutable; VanBlog 200 throughout
- draft create/save/conflict/reload, private article unlock/rotation/expiry,
  private media grant+reference scoping, DELETE cleanup
- two real publish builds promoted 142 files each and rollback swapped releases
- all five layout demos, callouts/details and the photo-journal gallery served
  correctly (20 checks); gallery image `200 image/webp`

## Acceptance status

1. **Real-device editor acceptance** — owner checked on real devices; no
   obvious problems reported (2026-12-06). Formal sign-off is part of the
   release approval.
2. **Backup and restore drill — passed (2026-12-06).** Consistent SQLite
   snapshot (`VACUUM INTO`, `PRAGMA integrity_check = ok`) plus media,
   private-media, releases, `content/` and `.env.production`; restored into an
   isolated loopback instance on port 4300 and verified 7/7: draft content,
   media record + file (`image/webp`), private unlock + page, view counters,
   and the served release root. Seed data on staging was cleaned up afterwards.
3. **Full browser XSS regression — passed (2026-12-06).**
   - Public article with script/onerror/javascript:/iframe/object/embed/SVG/
     `ontoggle`/`<style>`/remote script + hostile callout and gallery:
     `window.__pwned` remained undefined, 0 event attributes, 0 dangerous
     `href`/`src`, 0 iframes/objects, gallery kept only the safe image, inline
     script attempts blocked by CSP.
   - Private article with the same corpus (after unlock): same result.
   - Admin Editor Lab with hostile input and the structured preview: callout
     rendered, 0 scripts/iframes in the preview, title rendered as text,
     dangerous attributes/links 0, remote image blocked by the admin CSP,
     `window.__pwned` undefined.
4. **Owner UI/typography acceptance** — owner checked the five templates and
   demo articles; no obvious problems reported (2026-12-06).

Remaining: owner approval to tag `v0.1.0-alpha.1` and merge `dev` → `main`.

## Documentation

- `README.md` / `README_EN.md`
- `docs/DEPLOYMENT.md`, `docs/MEDIA.md`, `docs/IR_EDITOR.md`
- `docs/DRAFTS.md`, `docs/PUBLISH.md`, `docs/PRIVATE.md`
- `docs/TEMPLATES.md`, `docs/DIRECTIVES.md`
- `docs/SESSION_HANDOFF.md`

## Post-release fixes included in `v0.1.0-alpha.2`

A user report exposed a precompression/CSP interaction in alpha.1: precompressed
HTML (`.br`/`.gz`) was passed to the CSP hasher as a compressed path, so the
response lost its inline-script hashes and the public site did not hydrate (the
theme toggle appeared dead). The hasher now strips the compression suffix, and a
regression test covers gzip/brotli responses. Narrow-screen code blocks also keep
their borders instead of a negative margin. 109 tests pass.

## After Alpha

VanBlog migration design (read-only dry-run first), private reading-shell
template parity, EXIF/lightbox galleries, and optional MCP tools. VanBlog stays
untouched throughout Alpha.
