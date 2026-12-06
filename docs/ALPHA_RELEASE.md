# Alpha release checklist

Status: staging is deployed and exercised over real HTTPS; the automated release
gate is green. **Not yet tagged or merged to `main`** — several owner-facing
acceptance items remain (see "Blocking items before the tag").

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

## Version candidate

```text
0.1.0-alpha.1
```

Do not tag or merge to `main` without explicit owner approval.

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

## Blocking items before the tag

1. **Real-device editor acceptance** — iPhone Safari and Android Chrome:
   Chinese IME composition, candidates, selection, undo, soft keyboard, safe
   areas, sustained typing performance on real devices (not emulation).
2. **Backup and restore drill** — back up `storage/` and `.env.production`,
   restore into a throwaway instance, verify drafts/media/grants/views and the
   release directory; no production write credentials.
3. **Full browser XSS regression** — one complete pass over public article,
   admin editor/preview, private article page and gallery rendering with the
   documented hostile corpus (unit coverage exists; the end-to-end sweep is
   partially done).
4. **Owner UI/typography acceptance** — desktop and narrow screenshots of the
   five templates and demo articles; accessibility and forced-colors review.
5. **Release approval** — tag `v0.1.0-alpha.1` and consider `main` only after
   the owner confirms items 1–4.

## Documentation

- `README.md` / `README_EN.md`
- `docs/DEPLOYMENT.md`, `docs/MEDIA.md`, `docs/IR_EDITOR.md`
- `docs/DRAFTS.md`, `docs/PUBLISH.md`, `docs/PRIVATE.md`
- `docs/TEMPLATES.md`, `docs/DIRECTIVES.md`
- `docs/SESSION_HANDOFF.md`

## After Alpha

VanBlog migration design (read-only dry-run first), private reading-shell
template parity, EXIF/lightbox galleries, and optional MCP tools. VanBlog stays
untouched throughout Alpha.
