# Northframe v0.1.1 release notes

Status: **released as `v0.1.1` on 2026-12-25.** Patch release following the
first stable release `v0.1.0`; full feature highlights and known limitations
from the stable line are archived in `docs/RELEASE_NOTES_v0.1.0.md`.

## Patch highlights

### Mobile public header after touch navigation

- **Bug**: on phones, tapping a top navigation link left pointer focus on the
  link after client-side navigation. The scroll chrome treated any header focus
  as keyboard focus (`header.contains(document.activeElement)`) and CSS used
  `.site-header[data-hidden]:focus-within`, so the header stayed pinned open
  while scrolling down. The back-to-top button moved focus to `#main-content`,
  which is why scrolling down worked again after returning to the top.
- **Fix**: `headerHasKeyboardFocus()` only pins the header for
  `:focus-visible` keyboard focus; scroll updates use that check, and CSS now
  uses `.site-header[data-hidden]:has(:focus-visible)`. Tapping a nav link and
  scrolling down hides the header normally, while keyboard Tab navigation into
  the header still reveals it.
- **Tests**: added regression coverage for keyboard-only focus pinning and the
  hidden-header CSS selector; the web suite now has 99 tests (336 total).
- **Docs**: updated README/README_EN, `docs/DEVELOPMENT.md`,
  `docs/NORTHFRAME_EDITOR.md` and the public Wiki.

### Release maintenance

- Workspace/application versions are bumped from `0.1.0` to `0.1.1` (root,
  `@northframe/admin`, `@northframe/service`, `@northframe/web`,
  `@northframe/content`, `@northframe/ui`, `package-lock.json`, `/api/v1/health`,
  MCP server info and the admin version page); standalone
  `@northframe/editor` and `@northframe/article-view` remain `0.1.0`.
- `docs/RELEASE_NOTES.md` now tracks the current stable release; v0.1.0 notes
  are preserved at `docs/RELEASE_NOTES_v0.1.0.md`.
- No content, media, SQLite schema or environment migration is required from
  `v0.1.0`; optional MCP/OIDC remain default-off and existing configuration is
  compatible.

## Verification

- `npm run typecheck` — passed for all workspaces.
- `npm test` — **336/336** passed (root 3, admin 48, service 145, web 99,
  content 17, editor 24).
- `npm run test:production-build` — passed: **634** public artifact files,
  13 canaries, no private/draft leaks or sourcemaps, design-preview routes and
  assets excluded.
- `npm audit --omit=dev` — unchanged known **3 low** entries from the nested
  `remark-math -> micromark-extension-math -> katex` parser dependency
  (`GHSA-238p-pmpm-9mq7`); no high or critical findings. Direct rendering uses
  `katex@0.19.1` with `trust: false`; do not apply the forced downgrade.
- Mobile browser checks (390×844, touch emulation) on local, production and
  demo: tapping 归档 -> `/archive/` left focus on the header link
  (`:focus-visible=false`), then scrolling down set `data-hidden=true` and
  translated the header out of view; keyboard Tab focus revealed it again;
  console errors were empty.

## Upgrade and release operations

- Workspace versions, `package-lock.json`, `/api/v1/health`, MCP server
  metadata and the admin version page are aligned to `0.1.1`.
- Release operations completed on 2026-12-25:
  1. release commit merged into `main` and pushed to Gitea/GitHub;
  2. annotated `v0.1.1` tag pushed to both remotes and GitHub Release published
     (not a prerelease);
  3. production/demo service + admin rebuilt and restarted; public static
     releases were promoted with the touch-header fix; `/api/v1/health` and the
     version page report `0.1.1`, public/admin pages and new assets return 200,
     and private tools overlay integrity is unchanged;
  4. README/Wiki current-release text and the operational handoff record
     updated.

## Not included / known limitations

See `docs/RELEASE_NOTES_v0.1.0.md` for the complete list. Unchanged limitations
include: MCP default-off, legacy VanBlog retained for rollback, offsite backup
destination pending owner decision, no zero-downtime deployment, wide-desktop
only dynamic background, lightweight private runtime shell, single-admin
authentication (no multi-user RBAC/guest authors), restart required after
SQLite backup restore, and real-device iOS/Android editor IME checks remaining
follow-up validation.
