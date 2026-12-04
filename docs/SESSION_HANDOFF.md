# Northframe session handoff — 2026-12-05 (Vditor IR update)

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
- 37 tests passed, typecheck passed, artifact isolation passed, npm audit 0

## 2.1 Branching policy

All development after the owner's instruction must happen on the tracked `dev`
branch. Do not merge `dev` into `main` until the owner explicitly confirms the
milestone. Create focused commits on `dev`, push them, and document verification
results. `main` remains the previously accepted baseline.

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

Cherry has now been visually and functionally accepted on desktop in light and
dark themes after a clean dev-server restart:

- Workbench is visible instead of the stale CodeMirror lab
- Toolbar typography, radius, colors, borders and shadows follow Northframe tokens
- Typography adapter matches the public `.prose` rules (17px/1.95, headings,
  tables, code, blockquotes, images)
- KaTeX 0.19.1 is self-hosted and injected through `externals.katex`; real formula
  output replaced the async placeholder
- Mermaid renders a real SVG with Northframe blue/light-blue node colors
- Raw `<script>` remains text, executes nothing, and generates no script node
- Browser showed zero external CDN resources
- Cherry toolbar items were upgraded with role/tabindex/keyboard activation
- CodeMirror line numbers are enabled
- No console errors and no page-level horizontal overflow

The floating TOC overlap matches upstream behavior; the owner explicitly said it
is not a blocking issue. Keep it unless the owner later requests a custom outline.

### New editor-direction requirement: Typora-style IR

The owner now prioritizes Typora-like Instant Rendering, especially on mobile:
valid/completed Markdown becomes rendered prose in place, while unfinished syntax
stays source. Cherry Core has no true IR mode; CSS hiding Markdown markers would
break editing semantics and is not acceptable.

Vditor's official `ir` mode was exercised and provides the requested behavior.
An isolated **Vditor 4.0.1 IR prototype** is now integrated as the current Editor
Lab on `dev`, still inside the same Northframe workbench shell and without server
writes. See `docs/IR_EDITOR.md`.

Verified: in-place H1/H2/table/formula/Mermaid rendering, full-width IR, dark
tokens, raw-script non-execution, no external CDN, self-hosted Vditor assets,
96-section long document (96 H2 / 769 IR nodes), 390px single-column layout and
zero known dependency vulnerabilities. The production editor chunk is about
302 KB JS / 64 KB CSS.

Not yet accepted: exact Markdown round-trip of the legacy corpus, real iOS/Android
Chinese IME and keyboard behavior, remote-image policy, typing latency/memory and
final Cherry removal. Do not merge to `main` or call the editor final until those
gates pass. Do not maintain Cherry and Vditor as two production visual languages;
Cherry stays only as the fallback source during evaluation.

## 5. Immediate next steps for the next session

1. Run `git status --short --branch` and `git log -5 --oneline`; confirm branch is
   `dev`. Read this file, `AGENTS.md`, and `docs/DESIGN_SYSTEM.md`.
2. Run `npm run typecheck` and `npm test` to re-establish the baseline.
3. Build an isolated Vditor IR lab under `apps/admin/src/editor/` using the same
   workbench shell, design tokens, synthetic long document, IndexedDB recovery and
   admin authentication. Do not open server writes.
4. Configure `mode: 'ir'`, self-host all Vditor runtime assets (no CDN), and verify
   formulas/Mermaid/security under the same pinned versions.
5. Verify Markdown round-trip on the legacy corpus: raw HTML, `:::tip`, `<!-- more -->`,
   frontmatter, math/Mermaid, tables, lists and comments. Reject the candidate if
   source changes unexpectedly.
6. Verify Chinese IME, long-document responsiveness and keyboard/mobile layout.
   Review the official `sweet-mobile` behavior but apply Northframe UI and
   `visualViewport` keyboard handling.
7. Compare the Vditor IR experience against the accepted Cherry desktop workbench.
   If it passes, replace Cherry in the same workbench shell; do not maintain two
   editor products.
8. After editor direction is settled, integrate real drafts with revision/ETag,
   atomic writes and conflict tests.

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
