# Northframe session handoff — 2026-12-04

Read this file first, then `AGENTS.md` and `docs/DEVELOPMENT.md`.
This snapshot is written during a deliberate pause to preserve context. It records
actual implementation status, not an alpha completion claim.

## 1. Hard constraints

- VanBlog remains the only production blog. Do not restart, replace, migrate, or
  shut it down without explicit owner approval.
- Do not expose the current alpha admin service to the LAN or Internet.
- Never commit `.env`, real articles/drafts, SQLite, cookies, tokens, passwords,
  SSH keys, uploaded media, or server secrets.
- Do not claim the new Cherry editor is visually or functionally accepted yet.
- Do not open article writes, upload, publish, or MCP mutation before their own
  security tests are complete.

## 2. Verified milestones already pushed

Remote: `https://git.polaristation.fun/Polaris_Yu/Northframe.git` (`main`, HTTPS only).

- `8db5cc9` — static publishing foundation
- `1b6542c` — bilingual README/progress
- `53629d1` — comprehensive developer handoff
- `39509c7` — administrator authentication and CodeMirror editor lab

Verified before this pause:

- Static public site, five interactive design previews, production/review build isolation
- Admin scrypt authentication, hashed sessions, CSRF, login limits, expiry,
  credential rotation and disabled-auth revocation
- Separate public/admin hostnames; local public is `localhost`, admin is `127.0.0.1`
- Public-host and percent-encoded admin paths return 404 with no-store
- Fail-closed login/view rate limiters; blocked IP creates no account-limit keys
- Real browser login/logout and two-tab session synchronization
- CodeMirror editor lab: 96-section, 78,951-character synthetic document,
  IndexedDB reload recovery, safe raw-HTML preview, lazy loading
- 36 tests passed, typecheck passed, artifact isolation passed, npm audit 0

## 3. Cherry decision and current uncommitted-then-preserved work

The owner found the CodeMirror lab too simple and chose **Cherry Markdown** for a
more mature workbench, with a strict requirement that every component share one
visual identity rather than looking like independent plugins.

Newly documented decision:

- `docs/DESIGN_SYSTEM.md` defines the single token source, layout roles, Cherry
  adapter rules, template consistency, and review checklist.
- `THIRD_PARTY_NOTICES.md` now includes Cherry (Apache-2.0) and Vditor references.
- `packages/ui/src/tokens.css` adds a shared `--warning` token.

New implementation files:

- `apps/admin/src/editor/cherry-workbench.tsx`
- `apps/admin/src/editor/cherry-workbench.css`
- `apps/admin/src/editor/index.ts` now exports `CherryWorkbench as EditorLab`

Dependency added to `apps/admin/package.json`:

- `cherry-markdown@0.11.14`

Current build facts:

- Admin TypeScript check passes.
- Admin production build passes.
- Initial admin JS chunk is about 230 KB; the lazy Cherry editor chunk is about
  1.90 MB. Mermaid, KaTeX, ELK, etc. are separate async chunks.
- Editor CSS is about 261 KB before gzip. Vite large-chunk warnings remain visible.
- Do not hide those warnings or increase the limit without an explicit decision.

## 4. Cherry implementation details, not yet browser-accepted

The new component uses:

- `cherry-markdown.core.esm.js`, not the much larger full build
- Dynamic Mermaid plugin + Mermaid imports, registered once
- Cherry toolbar, outline, search/replace, tables, formula, export, fullscreen,
  document/info side panels, bottom save/status bar
- `IndexedDB` through the existing `recovery.ts`
- Synthetic 96-section long-document generation
- A simulated data-URI upload only; no server upload or article writes
- A token adapter covering Cherry colors, spacing, fonts, border radius, shadows,
  toolbar/dropdown/bubble/TOC/table/code/mermaid and dark mode
- `border-radius: 0` and `box-shadow: none` throughout the workbench
- A three-state system/light/dark theme button

**Important:** at the pause, the browser still displayed the previous CodeMirror
lab after the index export change, although the new Cherry component compiled.
This may be a stale Vite/HMR view. It has NOT been established that Cherry mounts,
renders, or looks correct. No claim of Cherry formula/Mermaid rendering success
is allowed yet.

## 5. Immediate next steps for the next session

1. Run `git status --short --branch` and `git log -5 --oneline`; read this file and
   `docs/DESIGN_SYSTEM.md`. Do not delete unfamiliar work.
2. Run `npm run typecheck` and `npm test` to re-establish the baseline.
3. Fully restart `npm run dev` (or hard-refresh the admin page) and open
   `http://127.0.0.1:5173/`, then Editor Lab. Verify the visible component is
   actually `技术写作工作台`, not the old `Markdown source, kept stable.` lab.
4. If Cherry initialization fails, inspect browser console/network before changing
   configuration. The last confirmed state was compilation success without visual
   acceptance.
5. Check toolbar/layout, side panels, raw HTML sanitization, formulas, Mermaid,
   dark mode, narrow screens, horizontal overflow, and no external CDN requests.
6. Check mobile source/preview behavior on actual devices later; do not infer it
   from a desktop screenshot.
7. Only after visual/behavior acceptance, optimize Mermaid to load only when the
   document contains Mermaid instead of loading it on every workbench mount.
8. Then integrate real drafts with revision/ETag, atomic writes and conflict tests.

## 6. Specific implementation items to review before calling Cherry complete

- Verify `Cherry.usePlugin` registration and Mermaid rendering actually work.
- Verify `beforeImageMounted` / `urlProcessor` behavior and lazy-image handling;
  current code intentionally allows only local/demo image paths.
- The upload callback is explicitly simulated and must not be mistaken for an
  authenticated media upload implementation.
- Initial theme logic currently uses system preference; ensure saved `nf-theme`
  is also applied on mount, not just after pressing the theme button.
- Review the full token adapter on actual DOM. It must not leave orange/dark
  Cherry themes, pill buttons, arbitrary shadows, or unrelated fonts behind.
- Keep the old CodeMirror files as fallback until the Cherry experience passes.
- Consider deferring Mermaid loading for documents without Mermaid to reduce the
  initial workbench payload.
- Preserve revision/conflict security; do not turn local recovery into a pretend
  server save.

## 7. Draft work that follows Cherry acceptance

The next production-facing vertical slice is real draft read/write:

- separate ignored `content/drafts/`
- slug/path/junction/symlink/ADS/UNC validation
- atomic file replacement with the previous file preserved on failure
- content-derived revision/ETag and `If-Match`; 409 on conflicts
- admin-only, no-store draft list/detail/update APIs
- no public/publish/delete/upload endpoints initially
- IndexedDB remains recovery, with real server save states and conflict UI
- private/draft canary scans on every public build

After that: media/revision history, atomic publish/rollback, KaTeX/MathJax and
Mermaid compatibility, private articles/media, VanBlog migration, then read-only MCP.

## 8. Useful commands and addresses

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run test:production-build
```

After the last command, restore the review build if needed:

```powershell
$env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
$env:NORTHFRAME_SITE_URL='http://localhost:4200'
npm run build --workspace @northframe/web
npm run test:artifacts
```

- Public dev: `http://localhost:3000`
- Admin dev: `http://127.0.0.1:5173`
- Design lab: `http://localhost:4200/design/`
- Service health: `http://localhost:4100/api/v1/health`

Admin credentials are in the ignored local `.env`; they are intentionally not
recorded here. If authentication needs to be recreated, use
`npm run hash-password --workspace @northframe/service` and configure both
`NORTHFRAME_ADMIN_USERNAME` and `NORTHFRAME_ADMIN_PASSWORD_HASH` plus
`NORTHFRAME_ADMIN_ORIGIN`.

## 9. Reporting discipline

When resuming, report only what is re-verified. Use these distinctions:

- Implemented and verified: items in section 2
- Implemented but awaiting visual verification: Cherry Workbench and token adapter
- Design only: production renderer parity, real drafts, publishing, private articles,
  migration, and MCP
- Not allowed yet: public exposure, real writes/publish, production cutover
