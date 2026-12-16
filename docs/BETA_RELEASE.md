# Northframe beta release — v0.1.0-beta.1

Status: **prepared for the first public beta release (2026-12-15).**
Version `0.1.0-beta.1`; release notes below are ready to publish once the
maintainer confirms the tag and GitHub release.

## Highlights since v0.1.0-alpha.3

- **Complete admin console**: overview, in-place article editing with revision
  snapshots and restore, public/private media library with WebP/gallery
  variants and reference-aware orphan cleanup, site settings, comments and
  guestbook moderation, backups, release history/rollback and audit log.
- **Self-hosted comments**: SQLite-backed article comments and guestbook with
  pending-first moderation, replies, blocklist, honeypot, minimum submit time
  and salted HMAC rate limiting; no IP addresses are stored.
- **Backups and operations**: streamed tar.gz archives containing content,
  public/private media and a SQLite `VACUUM INTO` snapshot with SHA-256
  verification; restore performs a safety backup and stages the DB snapshot for
  the next service start.
- **Editor Lab refresh**: compact top bar, split document/media and
  information/preview panels, responsive layout, Vditor IR self-hosted assets
  and IndexedDB recovery.
- **SEO and metadata**: canonical URLs on all pages, Open Graph/Twitter cards
  with a default 1200×630 PNG share image and SVG fallback, JSON-LD
  (`WebSite`, `Person`, `BlogPosting`, `BreadcrumbList`), favicon/Apple icons
  and `noindex` for the search page.
- **Article cover presentation**: cover titles render as a title-area backdrop
  with a theme-aware gradient scrim; the admin editor provides a draggable
  crop preview and centre-relative X/Y offsets (`coverPosition`) that adapt to
  responsive header aspect ratios.
- **Performance and accessibility**: public test homepage achieved 100 across
  Performance, Accessibility, Best Practices and SEO in PageSpeed Insights
  (desktop and mobile), with WCAG AA secondary text contrast tokens and lighter
  gallery derivatives.
- **Deployment packaging**: fixed-argument serialized builds, artifact
  isolation scans, Linux/Windows native optional dependencies in the lockfile,
  Caddy/systemd examples and production-test deployment documentation.
- **Security hardening (2026-12-16 audit fixes)**: route-scoped Origin and
  Fetch-Metadata enforcement (admin only admin origin + `same-origin`, public
  writes only public origin), pinned global login/private-unlock rate budgets
  with LRU bounded tables, comment read rate limits and queue caps, rendered-
  resource private-media authorization with normalized public media scans,
  transactional backup restore with tar checksum/hash verification and restart
  write lock, shared build/rollback mutex and rollback rate limit, AVIF/HEIF
  policy, strict comment IDs/YAML, admin CSP/entity-safe preview sanitizer,
  reserved-site-path URL validation and systemd build-path isolation.

## Verification

- `npm run typecheck` — pass
- `npm test` — **253/253** pass (root 2, admin 57, service 111, web 70, content 13)
- `npm run test:production-build` — pass (artifact isolation and design-preview
  exclusion scans)
- Public test host: `https://northframe.polaristation.fun`; admin:
  `https://northframe-admin.polaristation.fun` (web release `91bb4e474142`;
  service/admin rebuilt with the security-hardening commit)
- VanBlog production remains separate and untouched.

## Not included / known limitations

- MCP interface is designed in `docs/MCP.md` but **not enabled** in this beta.
- The existing VanBlog blog remains the production blog; final domain/cutover
  requires separate owner approval.
- No zero-downtime deployment or multi-host orchestration yet.
- Scheduled backups, retention/offsite automation and a disposable-host restore
  drill remain follow-up work.
- Private runtime pages use a dedicated lightweight shell rather than full
  template parity.
- Single-administrator authentication only; multi-user RBAC, MFA and recovery
  codes are not implemented in beta.
- Restoring a backup that includes SQLite requires a service restart; mutations
  are rejected with 503 until then.
- Upstream low-severity markdown/math dependency advisories remain tracked for
  dependency review.

## Quick start

```sh
npm ci
npm run dev
```

See `README.md` / `README_EN.md` for screenshots and the feature tour, and
`docs/DEPLOYMENT.md`, `docs/ADMIN.md`, `docs/MEDIA.md`, `docs/TEMPLATES.md`,
`docs/MCP.md` and `docs/ROADMAP.md` for details.
