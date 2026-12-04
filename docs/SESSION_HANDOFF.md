# Northframe session handoff — 2026-12-05

This is the canonical resume point. It is written because the prior conversation is
near its context limit. Do not rely on old chat history; use this file, `AGENTS.md`,
`docs/DEVELOPMENT.md`, `docs/IR_EDITOR.md`, and `docs/DESIGN_SYSTEM.md`.

## Branch and repository

- Git branch: `dev` (tracking `origin/dev`)
- Latest pushed commit: `dc42862 feat: add Vditor instant-rendering editor prototype`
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
- No article write, media upload, publish, or MCP mutation API is enabled yet.
- Do not claim the editor is final or the project is ready for cutover.
- Preserve one visual language; do not let a third-party editor bring its own
  independent brand/theme.

## Verified baseline

- Static public frontend, five interactive design previews, RSS/sitemap/search
- Public/draft/private canary isolation and production design-preview exclusion
- Admin scrypt auth, hashed sessions, CSRF, rate limiting, expiry/rotation,
  disabled-auth revocation, and public/admin hostname isolation
- Real login/logout and two-tab session synchronization
- 37 project tests pass; typecheck passes; public artifact isolation passes;
  `npm audit --omit=dev` reports 0 known vulnerabilities
- Existing VanBlog has never been modified by this project

## Current editor state

`apps/admin/src/editor/index.ts` currently exports `VditorWorkbench as EditorLab`.
The visible Editor Lab is now **Vditor 4.0.1 IR**, not Cherry or CodeMirror.

Retained comparison/fallback code:

- `vditor-workbench.tsx` / `vditor-workbench.css` — current prototype
- `cherry-workbench.tsx` / `cherry-workbench.css` — accepted desktop reference,
  no longer exported; its CSS also contains the shared workbench shell layout
- `codemirror-editor.tsx`, `editor-lab.*` — earlier CodeMirror reference
- `synthetic-document.ts` and `recovery.ts` are shared by the prototypes

Do not maintain multiple production editors. Cherry/CodeMirror are fallbacks until
Vditor passes all acceptance gates, then remove the unused implementations and
extract the shared workbench shell CSS into a neutral file.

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
- Editor occupies full remaining width when side panels are closed
- Dark mode follows Northframe tokens; Mermaid node fill/stroke are Northframe
  blue/light-blue, not Vditor defaults
- Raw `<script>` generated zero script nodes and did not execute
- Browser console had no errors
- 96-section / 78,951-character fixture rendered 96 H2 blocks and 769 IR nodes
- 390px same-origin iframe: single-column full-width editor, responsive top bar,
  hidden side panels, no horizontal page overflow
- Admin production build: initial JS ~229 KB; lazy editor JS ~302 KB; editor CSS
  ~64 KB; formula/Mermaid runtime assets are self-hosted/lazy
- 37 total tests pass, including Vditor remote-image-source regression test

An automated `fill`/`press` sequence cannot faithfully exercise Vditor's keyboard
pipeline. It is not evidence of Chinese IME or cursor-level IR behavior. Real-device
testing is still required.

## Vditor IR: blocking acceptance gates

1. **Markdown source fidelity** — round-trip the legacy corpus and compare exact
   source. Cover raw HTML, `:::tip`, `<!-- more -->`, frontmatter, tables, math,
   Mermaid, comments, links and code. Reject any silent source rewrite.
2. **Real Chinese IME** — iPhone Safari and Android Chrome composition,
   candidates, selection, undo, autocorrect and long sessions.
3. **Mobile keyboard** — visualViewport, toolbar placement, safe area, focus and
   orientation. The 390px iframe test is layout smoke only.
4. **Remote images** — IR must not fetch arbitrary external images. Current preview
   transform strips remote `<img>` sources; IR contenteditable behavior still needs
   explicit verification/custom renderer if necessary.
5. **Security corpus** — hostile HTML, event attributes, unsafe URLs, Mermaid
   settings and formulas in IR and preview.
6. **Typing performance** — sustained input, memory, undo and autosave on the
   96-section fixture, not only initial render.
7. **Accessibility and theme** — toolbar keyboard navigation, focus, forced-colors,
   dark/light, no independent Vditor skin or rounded visual language.
8. **Final selection** — if accepted, make Vditor the only editor, remove Cherry and
   CodeMirror production code, then connect real drafts.

## Immediate next work order

1. Run `git status --short --branch`, `npm run typecheck`, `npm test`.
2. Implement a source-fidelity harness using the current Vditor/Lute parser and the
   representative legacy Markdown. Compare `setValue -> getValue` and editing
   round-trips byte-for-byte where semantic preservation is expected.
3. Fix only concrete fidelity/security failures, documenting exceptions.
4. Run real-device Chinese IME/mobile keyboard tests; do not infer from iframe.
5. Connect the accepted editor to real versioned draft APIs (next implementation
   milestone): separate `content/drafts/`, atomic writes, path/symlink guards,
   SHA-256 revision/ETag, `If-Match`, 409 conflicts, admin-only no-store APIs.
6. Only after editor acceptance: remove unused editor variants, extract shared shell
   CSS, update docs/tests, and consider merging `dev` to `main` only with owner approval.

## Development commands

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build --workspace @northframe/admin
npm audit --omit=dev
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
- `docs/DESIGN_SYSTEM.md` — unified UI rules and editor adapter constraints
- `docs/AUTHENTICATION.md` — admin auth model
- `docs/ROADMAP.md` — phases and cutover restriction
- `docs/EDITING_AND_TYPOGRAPHY.md` — long-form editing/rendering requirements
- `docs/MCP.md` — future read-only/author/publish MCP scopes
- `docs/OPEN_SOURCE_REFERENCES.md` — evaluated upstream projects
