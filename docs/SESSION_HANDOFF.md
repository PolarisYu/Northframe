# Northframe session handoff — 2026-12-05 (drafts update)

Canonical resume point. Do not rely on old chat history; use this file, `AGENTS.md`,
`docs/DEVELOPMENT.md`, `docs/IR_EDITOR.md`, `docs/DRAFTS.md`, `docs/MEDIA.md`,
`docs/DEPLOYMENT.md`, `docs/ALPHA_RELEASE.md`, and `docs/DESIGN_SYSTEM.md`.

## Branch and repository

- Local repo: `D:\Code\OpenSource\Northframe`
- Branch: `dev`, tracking `origin/dev`
- Latest code commit: `39aee51 feat: add the workbench media panel`
  (a documentation checkpoint may follow; run `git log -1 --oneline`)
- `main` is untouched and must not be merged without explicit owner approval.
- Remote: `https://git.polaristation.fun/Polaris_Yu/Northframe.git`
- HTTPS push intermittently fails authentication once; retry immediately.
- Working tree was clean at this snapshot.

## At a glance

- Public frontend: Next.js 16.5 static export
- Admin: Vite + React authenticated console
- Service: Fastify 5, SQLite, WebP media upload, versioned draft read/write
- Editor: Vditor 4.0.1
  - Mobile/narrow: single-column Instant Rendering (IR)
  - Desktop split: raw Markdown source (SV) + rendered preview
- Versioned drafts are implemented: `content/drafts/`, atomic writes,
  SHA-256 ETag/`If-Match`, 409 conflicts, admin-only no-store APIs, and the
  workbench documents panel is connected end-to-end (`docs/DRAFTS.md`).
- Staging runs the drafts build (redeployed 2026-12-05 12:31 CST). Public/admin
  200, Host-isolation 404s, unauthenticated draft-API 401, immutable asset
  caching and VanBlog 200 are verified over real DNS/HTTPS. The authenticated
  draft smoke also passed on staging: login, create/save, second-session 409,
  reload, hard breaks, recovery after refresh, DELETE 204, no console errors.
  The owner set a fresh staging-only password for this verification; it is not
  recorded here.
- Publishing to the public site is **not implemented**. VanBlog remains the only
  production blog.

## Hard constraints

- Never restart, replace, migrate, expose, or cut over VanBlog without explicit
  owner approval. VanBlog is still the only production blog.
- Staging admin is private-LAN only (`alpha-admin.polaristation.fun`). Do not expose
  it to the public Internet or move it to a public hostname.
- Local development stays loopback-only. The earlier Tailscale test access is closed.
- Never commit `.env*`, real content/drafts, SQLite, cookies, tokens, passwords, SSH
  keys, uploaded media, or server secrets.
- No publish, private-media, or MCP mutation API exists yet. Draft read/write and
  media upload are the only write paths.
- Preserve one visual language; do not wire Cherry/CodeMirror back in without an
  explicit decision.
- Do not merge `dev` into `main` or tag an Alpha release without owner confirmation.

## Staging deployment

- Host: `staging server`, `<staging-host>` (Fedora 43, Node 24.15)
- SSH: `ssh -i <ssh-key> <deploy-user>@<staging-host>`
- App: `/srv/northframe`
- Process: `systemctl --user northframe-alpha` (enabled, linger is on)
- Bind: `127.0.0.1:4100`
- Public: `https://alpha.polaristation.fun`
- Admin: `https://alpha-admin.polaristation.fun`
- DNS: RouterOS static A records on <router> point both names to `<staging-host>`
- RouterOS SSH: `ssh -i <router-key> admin@<router-host>`

Caddy:

- Existing `*.polaristation.fun` block was extended with two host routes to
  `127.0.0.1:4100`
- VanBlog’s host block and `/etc/caddy/caddy.env` were not modified
- Backup: `/etc/caddy/Caddyfile.pre-northframe-20261204`
- The routes were loaded through the Caddy Admin API and also written to the
  Caddyfile, so they survive a Caddy restart
- `caddy validate --config /etc/caddy/Caddyfile` passes

Verified over real DNS/HTTPS:

- Public/admin return 200; titles are the public site and `Northframe Console`
- Admin asset and admin API on the public host return 404
- Login returns `__Host-` Secure cookies; session and overview return 200
- Media upload returns WebP and `/media` serves `image/webp` with immutable caching
- Desktop split shows Markdown source on the left and preview on the right
- Switching `split → single → split` preserves the current Markdown
- Preview and IR share Northframe heading/body/code typography
- Browser console has no CSP errors after the external Vditor icon-script fix
- VanBlog `https://blog.polaristation.fun/` still returns 200

Staging admin credentials are not stored in Git. The username is `polaris`; the
plaintext staging password was provided in the owner conversation and the script
hash is in the host-only
`/srv/northframe/.env.production` (mode `600`). Do not copy the
password or `.env.production` into the repository.

## Local environment

- Local PowerShell Node processes were stopped by the owner because of abnormal CPU
  usage. No local dev server is assumed to be running.
- Start only when needed with `npm run dev`; web 3000, admin 5173, service 4100.
- `apps/web/out` currently contains the production build (13 pages), not the design
  preview gallery. Restore review pages with:

  ```powershell
  $env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
  npm run build --workspace @northframe/web
  npm run test:artifacts
  ```

## Editor implementation

- `apps/admin/src/editor/editor-layout.ts` decides `single` vs `split` from UA,
  pointer type, viewport width and aspect ratio (`nf-editor-layout` preference).
- `single` → Vditor `ir`; `split` → Vditor `sv` + preview.
- The editor is reinitialized when the mode changes; the current Markdown is
  captured before teardown so unsaved edits survive the switch.
- In split mode `.vditor-sv` is visible and `.vditor-ir` is hidden; in single mode
  the reverse. Both are controlled by `data-editor-layout`.
- Save/export:
  - IR: `serializeVditorIr()` (hard-break token, normalization)
  - SV: Vditor `getValue()` plus normalization
  - Untouched documents keep original bytes.
- Preview uses the same Northframe prose CSS as IR: 17px/1.95 body, shared heading
  scale, links, inline code, code blocks, tables, math and Mermaid.
- Vditor’s icon sprite is loaded externally with id `vditorIconScript`; do not
  revert to its inline injection (CSP).
- Admin HTML is `no-store`; hashed assets are immutable. Public HTML revalidates.
- Vite proxies `/api` and `/media` to 4100 and preserves Host.

## Server drafts

- `GET/PUT/DELETE /api/v1/admin/drafts[/:slug]`, admin host only, session +
  CSRF on mutations, no-store, 120 writes/10 min per admin/IP.
- `content/drafts/<slug>.md`, atomic temp+rename, symlink guard, 2 MiB/1000
  file limits; drafts root is rejected inside the public content or web roots.
- SHA-256 ETag + `If-Match`; create-only without `If-Match`; 409 returns
  `currentDigest`; per-slug serialized check-then-write (no last-write-wins).
- Workbench: real draft list, create/open/save, persistent conflict state with
  reload, IndexedDB stores slug + base digest for reload recovery.
- Custom Fastify error/not-found handlers must register **before**
  `await app.register(...)`; registering them afterwards left them inert and
  is covered by a 404-body regression test.
- Docs: `docs/DRAFTS.md`

## Media

- `POST /api/v1/admin/media`, authenticated + CSRF, admin host only
- `GET /api/v1/admin/media` lists files; `DELETE /api/v1/admin/media/:digest`
  refuses referenced files with 409 + `{ references }` (public posts + drafts
  are scanned), unlinks unreferenced files and prunes empty cd/ab directories
- 12 MiB upload limit, 40 MP input, long edge 2560, WebP quality 82
- Sharp decode/rotate/strip metadata; content-addressed SHA-256 paths under
  `storage/media`
- Atomic temp+rename, symlink guard; `/media` immutable caching
- Admin UI inserts the returned `/media/...webp`; avoids code/math/html blocks and
  falls back to the document end; the 媒体 panel lists and deletes files with
  two-step confirmation and exact reference locations
- Docs: `docs/MEDIA.md`

## Test and build baseline

- 81 total tests: 40 admin, 34 service, 2 web, 4 content, 1 script
- `npm run typecheck` passes
- `npm run test:production-build` passes
- `npm run verify:alpha` is the release gate
- `npm audit --omit=dev` reports 0 known vulnerabilities
- Public production home first-load ~161.6 KB Brotli; admin initial JS ~231 KB
  raw (~73 KB gzip); source/admin builds are precompressed
- Vditor runtime remains heavy: Lute ~581 KB gzip, Mermaid ~961 KB gzip, KaTeX
  ~74 KB gzip; first editor open with Mermaid is the main loading cost

## Not implemented / open

- Publishing drafts (staging build, canary scan, atomic promote, rollback)
- Private/password-protected media and article delivery
- Media variants, quotas; draft deletion in the workbench UI
- Revision history/diff/restore for drafts
- VanBlog content/media migration
- MCP server (design only)
- Real-device Chinese IME/keyboard and sustained typing benchmarks
- Production admin is a systemd **user** service on staging; root systemd unit exists
  as a template in `deploy/northframe.service` for production
- Alpha tag `v0.1.0-alpha.1` is not created; `dev` is not merged to `main`
- Local dev is intentionally stopped; do not start it without checking owner intent

## Immediate next work order

1. Read this file and run `git status --short --branch`, `npm run typecheck`,
   `npm test`.
2. If local dev is needed, start it deliberately and verify ports; it was stopped
   because of abnormal Node CPU.
3. ~~Redeploy staging with the drafts build~~ **Done 2026-12-05**, including the
   authenticated draft smoke (login, create/save, 409 conflict + reload, hard
   breaks, refresh recovery, DELETE 204). The test draft was removed afterwards.
4. ~~Media deletion~~ **Done** (list API, reference-checked DELETE, workbench
   媒体 panel, 3 new service tests, browser-verified). Next: private
   media/article separation and the publish pipeline. Staging runs the drafts
   build; redeploy for the media panel when convenient.
5. Only after owner confirmation: tag `v0.1.0-alpha.1` and consider `main`.

## Useful commands

```sh
npm run verify:alpha
npm run dev
npm run check:editor-fidelity -- --dir "I:\Backup\Vanblog"

# staging status
ssh -i <ssh-key> <deploy-user>@<staging-host> \
  "systemctl --user status northframe-alpha --no-pager"

# RouterOS DNS check
ssh -i <router-key> admin@<router-host> \
  '/ip dns static print where name~"alpha"'

# Caddy validation (read-only, no sudo needed)
ssh -i <ssh-key> <deploy-user>@<staging-host> \
  "/usr/local/bin/caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile"
```

## Documentation map

- `docs/IR_EDITOR.md` — editor modes, fidelity, mobile caret, security
- `docs/DRAFTS.md` — versioned draft API, storage, conflict model, workbench
- `docs/MEDIA.md` — WebP upload, storage, serving
- `docs/DEPLOYMENT.md` — production topology, Caddy, systemd, staging
- `docs/ALPHA_RELEASE.md` — Alpha scope and release checklist
- `docs/DESIGN_SYSTEM.md` — UI tokens and consistency rules
- `docs/AUTHENTICATION.md` — auth/cookie/CSRF model
- `docs/ROADMAP.md` — phases and cutover restriction
- `docs/EDITING_AND_TYPOGRAPHY.md` — long-form requirements
