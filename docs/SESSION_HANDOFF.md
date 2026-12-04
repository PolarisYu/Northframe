# Northframe session handoff — 2026-12-05

This is the canonical resume point. It is written because the prior conversation is
near its context limit. Do not rely on old chat history; use this file, `AGENTS.md`,
`docs/DEVELOPMENT.md`, `docs/IR_EDITOR.md`, `docs/MEDIA.md`, and
`docs/DESIGN_SYSTEM.md`.

## Branch and repository

- Git branch: `dev` (tracking `origin/dev`)
- Latest pushed checkpoint: adaptive editor layout plus authenticated WebP media
  upload on `dev`; run `git log -1 --oneline` for the exact hash.
- `main` remains at the earlier accepted baseline and must **not** be merged until
  the owner explicitly confirms the milestone.
- Remote: `https://git.polaristation.fun/Polaris_Yu/Northframe.git` (HTTPS; push
  may intermittently fail authentication and succeed on an immediate retry).
- Working tree was clean at the time of this snapshot.

## Non-negotiable constraints

- VanBlog remains the only production blog. Do not restart, replace, migrate,
  expose, or shut it down without explicit owner approval.
- Alpha admin is local-only (`127.0.0.1`). Do not expose it to LAN/Internet.
- Never commit `.env`, real content/drafts, SQLite, cookies, tokens, passwords,
  SSH keys, uploaded media, or server secrets.
- No article write, publish, or MCP mutation API is enabled. Authenticated media
  upload is enabled at `/api/v1/admin/media` and stores only optimized WebP.
- Do not claim the editor is final or the project is ready for cutover.
- Preserve one visual language; do not let a third-party editor bring its own
  independent brand/theme.

## Tailscale test access (reverted)

The owner-approved tailnet test performed on 2026-12-05 is closed. Admin is back
on `127.0.0.1:5173`, the service uses the `.env` admin origin, and the dev stack
was restarted normally. No Windows firewall rule was created and `tailscale serve`
was never enabled. Any future real-device session needs a new explicit approval.

## Verified baseline

- Static public frontend, five interactive design previews, RSS/sitemap/search
- Public/draft/private canary isolation and production design-preview exclusion
- Admin scrypt auth, hashed sessions, CSRF, rate limiting, expiry/rotation,
  disabled-auth revocation, and public/admin hostname isolation
- Real login/logout and two-tab session synchronization
- 73 project tests pass; typecheck passes; public artifact isolation passes;
  `npm audit --omit=dev` reports 0 known vulnerabilities
- Authenticated media upload converts images to WebP, caps the long edge at 2560,
  strips metadata, content-addresses files and serves them with immutable caching
- Production topology is implemented: the same service serves public and admin
  static roots on separate hostnames, with admin assets constrained to
  `NORTHFRAME_ADMIN_ORIGIN`; tests prove no cross-host asset leakage
- Existing VanBlog has never been modified by this project

## Staging deployment (2026-12-04)

A real staging instance now runs on `staging server` (`<staging-host>`):

- Public: `alpha.polaristation.fun`
- Admin: `alpha-admin.polaristation.fun`
- App: `/srv/northframe`
- Service: `systemd --user northframe-alpha`, enabled with linger
- Port: `127.0.0.1:4100`
- Caddy routes are inside the existing `*.polaristation.fun` block; backup at
  `/etc/caddy/Caddyfile.pre-northframe-20261204`
- VanBlog, its Caddy host block and `caddy.env` were not modified
- HTTPS via `curl --resolve` passes: public/admin 200, admin asset/API on public
  404, login with `__Host-` cookies, media upload and `/media` WebP serving
- Pending: Aliyun A records for both names to `<staging-host>`
- Staging admin credentials are managed outside Git; do not commit them

## Production deployment files

- `deploy/Caddyfile.example` — HTTPS reverse proxy for both hostnames
- `deploy/northframe.service` — systemd unit, loopback service, storage-only writes
- `deploy/env.production.example` — production environment template
- `docs/DEPLOYMENT.md` — install, build, permissions, verification, rollback
- Admin static hosting is enabled automatically in production, or explicitly with
  `NORTHFRAME_SERVE_ADMIN_STATIC=true`; it is off by default in local dev
- Admin assets are served only when the request Host matches the admin origin
- Real-build check passed: public and admin titles differ, admin JS is Brotli
  61.5 KB with immutable caching, and the same admin asset on the public host is 404
- Admin static assets are precompressed by the admin build as well
- Public static routes are constrained to the public hostname (plus localhost in
  dev), so an admin host without a build fails closed instead of showing the site
- Release gate: `npm run verify:alpha`; checklist is `docs/ALPHA_RELEASE.md`

## Performance snapshot (local, 2026-12-05)

Public production build:

- `out`: 865 KiB raw / 269 KiB gzip across 56 source files; precompression adds
  43 Brotli/Gzip siblings (862 KiB raw → 223 KiB Brotli total)
- Home first load with Brotli: ~161.6 KB total (HTML 3.3 KB, JS ~154.7 KB,
  CSS 3.6 KB)
- Largest JS asset: 229.5 KB raw → 61.4 KB Brotli
- `_next/static/**` is now `max-age=31536000, immutable`; HTML is
  `max-age=0, must-revalidate`
- Without precompression the same home page transferred ~555 KB; this was the
  largest easy performance win

Admin/editor build:

- Admin build precompresses `assets/**` and the self-hosted Vditor tree; the
  initial admin asset is served Brotli-compressed with immutable caching
- Initial admin JS 229.9 KB raw / 72.6 KB gzip
- Lazy editor JS 312.5 KB raw / 79.4 KB gzip; editor CSS 66.7 KB / 12.1 KB gzip
- Vditor runtime: Lute 3.6 MB raw / 581 KB gzip; Mermaid 3.5 MB raw / 961 KB gzip;
  KaTeX 271 KB / 74 KB gzip. Lute is required for IR; Mermaid/KaTeX load on demand,
  but the starter document contains both, so the first editor open is heavy.
- Dev process working sets: Next dev ~127 MB, Vite ~280 MB, service ~102 MB.
  Vite CPU time is dominated by long-running HMR/watchers and is not representative
  of production.
- Disk: node_modules ~734 MB, `.next` ~59 MB, `out` ~0.8 MB before precompressed
  siblings, storage ~0.6 MB.

Caveats: timings are localhost, not network/CPU/device benchmarks. The available
Lighthouse tool does not run the performance category. The current `out` is the
production build from this measurement; restore the design review build with
`NORTHFRAME_INCLUDE_DESIGN_PREVIEWS=true` when the template gallery is needed.

## Current editor state

`apps/admin/src/editor/index.ts` currently exports `VditorWorkbench as EditorLab`.
The visible Editor Lab is now **Vditor 4.0.1 IR**, not Cherry or CodeMirror.

Retained comparison/fallback code:

- `vditor-workbench.tsx` / `vditor-workbench.css` — current prototype
- `vditor-serialization.ts` — save/export serializer and normalization rules
- `editor-layout.ts` / `editor-layout.test.mjs` — auto single/split resolver
- `caret-scroll.ts` / `caret-scroll.test.mjs` — mobile keyboard/caret visibility
- `apps/service/src/media.ts` / `apps/service/test/media.test.ts` — WebP pipeline
- `docs/MEDIA.md` — upload contract, storage, serving and limits
- `vditor-roundtrip.test.mjs`, `vditor-serialization.test.mjs` — fidelity tests
- `scripts/check-vditor-fidelity.mjs` — read-only legacy-corpus report
- `cherry-workbench.tsx` / `cherry-workbench.css` — accepted desktop reference,
  no longer exported; its CSS also contains the shared workbench shell layout
- `codemirror-editor.tsx`, `editor-lab.*` — earlier CodeMirror reference
- `synthetic-document.ts` and `recovery.ts` are shared by the prototypes

Do not wire multiple production editors. Cherry/CodeMirror remain as fallback
source by explicit owner request; do not delete them without a new decision. If
the editor is finalized, extract the shared workbench shell CSS into a neutral
file.

## Vditor IR: verified facts

- Version: `vditor@4.0.1`
- Mode: `ir` (Instant Rendering)
- CDN option: `/vendor/vditor`
- Runtime assets are staged from the exact npm package into ignored
  `apps/admin/public/vendor/vditor/dist` by `scripts/stage-vditor-assets.mjs`,
  invoked by admin `predev` and `prebuild`
- No external CDN/network resource was requested in browser verification
- Valid H1/H2, table, KaTeX formula, and Mermaid render in place in the editor
- Incomplete/source syntax markers remain part of Vditor's IR editing model
- Workbench content width is fixed by removing duplicate CSS width/padding;
  Vditor itself centers content using `preview.maxWidth`
- Adaptive layout: wide desktop resolves to raw Markdown source + preview
  (763/763 px), narrow or touch devices resolve to single-column IR with a fixed
  bottom toolbar
- Switching layouts reinitializes Vditor in `sv` or `ir` mode and preserves the
  current Markdown, including unsaved edits
- Layout preference is `nf-editor-layout` in localStorage: `auto`, `single`, `split`
- Preview updates after document changes via a debounced MutationObserver; the
  preview pane shows heading, KaTeX and Mermaid in both themes
- Desktop toolbar is sticky at the top; compact toolbar is fixed at the viewport
  bottom with safe-area padding
- Compact-mode caret scrolling uses `visualViewport` plus the toolbar height on
  focus/tap/selection/input/resize, with retries for keyboard animation
- In single-column mode the SV source column is hidden; in desktop split it is the
  left editor. The WeChat preview switcher stays hidden.
- Dark mode follows Northframe tokens; Mermaid node fill/stroke are Northframe
  blue/light-blue, not Vditor defaults
- Raw `<script>` generated zero script nodes and did not execute
- Browser console had no errors
- 96-section / 78,951-character fixture rendered 96 H2 blocks and 769 IR nodes
- Earlier 390px same-origin iframe smoke: single-column full-width editor,
  responsive top bar, hidden side panels, no horizontal overflow. The new
  `frame-src 'none'` policy blocks embedding, so future mobile checks use device
  emulation or a real device.
- Admin production build: initial JS ~229 KB; lazy editor JS ~304 KB; editor CSS
  ~64 KB; formula/Mermaid runtime assets are self-hosted/lazy
- 73 total tests pass (40 admin, 26 service), including serialization, round-trip,
  image-policy, hostile-corpus, layout-resolver, caret-scroll, media and
  static-host-isolation tests

Source fidelity is now explicitly verified:

- `vditor.getValue()` drops hard line breaks and grows task-list spacing; never use
  it directly for save/export
- `serializeVditorIr()` replaces `<br>` with an invisible token before Lute
  serialization and restores two-space hard breaks, list continuation indent and
  blockquote prefixes; table/heading `<br>` stays literal HTML
- Task-list spacing is collapsed and `[x]` lowercased; table delimiter rows become
  `| --- |`; frontmatter gains a blank line; whitespace-only code lines are emptied
- Untouched documents keep exact original bytes until the first real edit
- Read-only VanBlog corpus check: 20/20 files converge after one pass, 20/20 have
  identical rendered text, 0 invalid UTF-8, 0 leaked tokens
- Canonicalisation still changes bytes (blank lines, table padding, list indent,
  trailing paragraph spaces, non-ASCII image URL encoding); this is documented

Remote images:

- Admin CSP restricts `img-src`, `media-src`, `frame-src`, `child-src`,
  `object-src`, `base-uri`, `form-action` and remote stylesheets
- A remote `https://tracker.invalid/pixel.png` was blocked with a CSP violation and
  `naturalWidth === 0`, while the Markdown source stayed intact
- `safePreviewHtml()` removes iframe/object/embed/link/meta/video/audio/SVG,
  `srcdoc`, `srcset`, `poster`, `action`, `background` and unsafe `href`
- Hostile corpus browser run: no script execution, no event attributes, remote
  loads blocked, preview pane contained none of the blocked elements
- Lighthouse accessibility on Editor Lab is 1.00: toolbar role/keyboard activation,
  file-input label, counter and inline-code contrast fixed; best-practices 0.5 is
  only Vditor's hidden source textarea paste guard, SEO is irrelevant (noindex)
- Production admin must send the same policy as an HTTP header

Performance:

- 96 sections / 78,951 chars: `serializeVditorIr()` ≈ 0.57 s, `getValue()` ≈ 0.54 s
- This is an upper bound and a known autosave cost; real typing latency is open

An automated `fill`/`press` sequence cannot faithfully exercise Vditor's keyboard
pipeline. It is not evidence of Chinese IME or cursor-level IR behavior. Real-device
testing is still required.

## Vditor IR: blocking acceptance gates

1. **Real Chinese IME** — iPhone Safari and Android Chrome composition,
   candidates, selection, undo, autocorrect and long sessions.
2. **Mobile keyboard** — visualViewport, toolbar placement, safe area, focus and
   orientation. The earlier 390px iframe smoke is superseded: `frame-src 'none'`
   now blocks embedding the admin, so use device emulation or a real device.
3. **Typing performance** — sustained input, memory, undo and autosave on real
   devices and the long-document fixture, not only one serialization call.
4. **Accessibility follow-through** — forced-colors and screen-reader behavior on
   real devices; Lighthouse accessibility is otherwise 1.00.
5. **Final selection** — keep Vditor as the only wired editor and connect real
   drafts. Cherry/CodeMirror source stays retained unless the owner later asks to
   delete it.

Markdown corpus fidelity, remote-image policy and the editor security corpus are no
longer open gates, but byte-level canonicalisation is documented rather than
eliminated, and production HTTP CSP/XSS testing is still release work.

## Immediate next work order

1. Run `git status --short --branch`, `npm run typecheck`, `npm test`.
2. Run `npm run check:editor-fidelity -- --dir "I:\Backup\Vanblog"` after any
   serialization change; it must stay at 20/20 convergent and 20/20 text-unchanged.
3. Run real-device Chinese IME/mobile keyboard tests; do not infer from iframe.
4. Measure sustained typing latency, undo and autosave on desktop and device.
5. Deploy to a staging host using `docs/DEPLOYMENT.md`; verify HTTPS, dual-host
   isolation, admin login/editor, media upload and public caching. This is the
   Alpha gate, not a VanBlog cutover.
6. Connect the accepted editor to real versioned draft APIs: separate
   `content/drafts/`, atomic writes, path/symlink guards, SHA-256 revision/ETag,
   `If-Match`, 409 conflicts, admin-only no-store APIs.
7. Keep Cherry/CodeMirror retained unless the owner asks to delete them; do not
   merge `dev` to `main` without explicit approval.

## Development commands

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build --workspace @northframe/admin
npm audit --omit=dev
npm run check:editor-fidelity -- --dir "I:\Backup\Vanblog"
```

- Public: `http://localhost:3000`
- Admin: `http://127.0.0.1:5173` → Editor Lab
- Static design review: `http://localhost:4200/design/`
- Service: `http://127.0.0.1:4100/api/v1/health`

Admin credentials are in ignored local `.env`, not in documentation. Recreate with:

```sh
npm run hash-password --workspace @northframe/service
```

Use both `NORTHFRAME_ADMIN_USERNAME`, `NORTHFRAME_ADMIN_PASSWORD_HASH`, and a
different-hostname `NORTHFRAME_ADMIN_ORIGIN`.

## Known tooling gotchas

- Vite may serve stale transformed modules/CSS after dependency or large CSS edits.
  Verify the served source before debugging component code; fully restart only the
  Northframe dev process if needed. Never kill unknown processes.
- Vditor runtime paths require staging at `public/vendor/vditor/dist`; it requests
  `${cdn}/dist/...`.
- Vditor IR centers content via JavaScript inline padding; do not reapply a fixed
  width/padding wrapper or content collapses to zero width.
- Never save/export with `vditor.getValue()` alone: Lute drops `<br>` hard breaks
  and grows task-list spacing. Use `serializeVditorIr()` from `vditor-serialization.ts`.
- Vditor accesses its runtime assets as `${cdn}/dist/...`; staging must write to
  `public/vendor/vditor/dist`, not `public/vendor/vditor`.
- Never style all `.vditor-reset pre`: math, Mermaid, HTML and code previews are
  all `<pre>` elements. Scope the dark code surface to real code blocks and use
  `--surface-subtle` for the others.
- Keep IR markers (`vditor-ir__marker*`) transparent; a background there shows as
  stray blocks around the caret on mobile.
- Code highlighting is `github-dark` because code blocks keep a dark surface in
  both themes.
- On mobile the Vditor toolbar is `position: fixed` at the viewport bottom because
  the editor shell's `overflow: hidden` defeats Vditor's sticky toolbar. Keep the
  56px workbench bottom padding and safe-area inset in sync with it.
- Desktop sticky toolbar requires `overflow: visible` on `.workbench-editor`.
- Vditor's `setPreviewMode('both')` also shows the SV textarea; it stays hidden and
  the preview is refreshed manually after IR changes.
- Layout decisions come from `editor-layout.ts`; change rules there and extend the
  unit tests rather than hard-coding another media query.
- Mobile caret scrolling depends on `visualViewport` and the fixed toolbar height;
  test it with a real soft keyboard, not desktop emulation.
- Vditor fullscreen makes `.vditor-ir > pre.vditor-reset` the scroll container;
  caret scrolling must use the nearest scrollable ancestor, not `window.scrollBy`.
- Compact toolbar dropdowns (`.vditor-hint`, `.vditor-menu`) are fixed bottom
  sheets above the toolbar; do not let the toolbar's `overflow-x: auto` clip them.
- `npm run test:production-build` excludes design previews and overwrites `out`.
  Restore review build afterward using `NORTHFRAME_INCLUDE_DESIGN_PREVIEWS=true`.
- Windows RSC export normalization must remain until the Next.js upstream fix is
  verified.
- The existing remote push intermittently fails authentication once; retry once as
  the owner confirmed.

## Documentation map

- `AGENTS.md` — coding-agent hard rules and current architecture
- `docs/DEVELOPMENT.md` — full technical stack/architecture/handoff
- `docs/IR_EDITOR.md` — Vditor IR prototype and acceptance gates
- `docs/MEDIA.md` — upload contract, WebP pipeline, storage and serving
- `docs/DEPLOYMENT.md` — production topology, Caddy, systemd, verification, rollback
- `docs/ALPHA_RELEASE.md` — first Alpha scope, gate, and staging checklist
- `docs/DEPLOYMENT.md` — production topology, Caddy, systemd, verification, rollback
- `docs/DESIGN_SYSTEM.md` — unified UI rules and editor adapter constraints
- `docs/AUTHENTICATION.md` — admin auth model
- `docs/ROADMAP.md` — phases and cutover restriction
- `docs/EDITING_AND_TYPOGRAPHY.md` — long-form editing/rendering requirements
- `docs/MCP.md` — future read-only/author/publish MCP scopes
- `docs/OPEN_SOURCE_REFERENCES.md` — evaluated upstream projects
