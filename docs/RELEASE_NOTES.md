# Northframe v0.1.2 release notes

Status: **released as `v0.1.2` on 2026-12-31.** Patch release following
`v0.1.0` and `v0.1.1`; full feature highlights from the first stable release
are archived in `docs/RELEASE_NOTES_v0.1.0.md`, and the `v0.1.1` patch notes in
`docs/RELEASE_NOTES_v0.1.1.md`.

## Patch highlights

### Northframe Editor split-view scroll alignment

- **Bug**: in desktop split mode, scrolling the Markdown source pane mapped
  preview scroll offsets by subtracting the first preview anchor top (the
  article cover/header/title template chrome) from every rendered block. Source
  at source line 5 therefore showed the preview header or an earlier block at
  the top, while scrolling the preview pane mapped back to source lines
  correctly with absolute anchor positions.
- **Fix**: `lineToPreviewTop()` now uses content-relative anchor tops directly
  (`anchor.top + ratio * anchor.height`) in both directions, matching
  `previewScrollToSourceLine()`/`previewScrollToSourceTop()`. Source line 1
  still maps to preview scroll `0` so the template header is visible at the very
  top; later blocks align with the preview viewport top in both directions.
- **Tests**: source → preview → source round-trip coverage and updated block
  anchor expectations in `packages/editor/test/scroll-sync.test.ts`.

### Instant editor empty-paragraph Backspace focus

- **Bug**: in instant rendering mode, pressing Enter created a focused empty new
  paragraph; pressing Backspace without typing removed the empty block but
  focused `baseBlocks[baseBlocks.length - 1]`, jumping to the last paragraph of
  the article instead of the adjacent preceding block.
- **Fix**: `mergeActiveWithPrevious()` now resolves the block immediately before
  the synthetic insertion index (`blockBeforeIndex(baseBlocks, current.block.index)`)
  and focuses it at its end, so Backspace returns to the paragraph/heading the
  user was editing.
- **Tests**: added empty synthetic-block focus fallback coverage in
  `packages/editor/test/document.test.ts`.

### Release maintenance

- Workspace/application versions are bumped from `0.1.1` to `0.1.2` (root,
  `@northframe/admin`, `@northframe/service`, `@northframe/web`,
  `@northframe/content`, `@northframe/ui`, `package-lock.json`, `/api/v1/health`,
  MCP server info and the admin version page); standalone `@northframe/editor`
  and `@northframe/article-view` remain `0.1.0`.
- `docs/RELEASE_NOTES.md` now tracks the current stable release; `v0.1.1` notes
  are preserved at `docs/RELEASE_NOTES_v0.1.1.md`.
- No content, media, SQLite schema or environment migration is required from
  `v0.1.1`; optional MCP/OIDC remain default-off and existing configuration is
  compatible.

## Verification

- `npm run typecheck` — passed for all workspaces.
- `npm test` — **338/338** passed (root 3, admin 48, service 145, web 99,
  content 17, editor 26).
- `npm run test:production-build` — passed: **634** public artifact files,
  13 canaries, no private/draft leaks or sourcemaps, design-preview routes and
  assets excluded.
- `npm audit --omit=dev` — **7 advisories (3 low, 4 moderate, no high or
  critical)**:
  - existing 3 low entries from the nested
    `remark-math -> micromark-extension-math -> katex` parser dependency
    (`GHSA-238p-pmpm-9mq7`); direct rendering uses `katex@0.19.1` with
    `trust: false`; do not apply the forced downgrade;
  - newly published 4 moderate entries in
    `@fastify/static@11.0.0 -> glob@14.0.7 -> minimatch@11.0.10`
    (`GHSA-c2rc-mfgr-7g6v`, `GHSA-hp5p-9wvv-f553`, `GHSA-ph72-6qx5-m2gq`,
    `GHSA-w4g8-mp59-hhc3`, `GHSA-p9q2-3w37-w9wr`, `GHSA-49wm-jrhm-7jr8`,
    `GHSA-2mvf-44v5-7m6v`, `GHSA-69rp-mmxg-f33g`, `GHSA-x3pc-7mcg-p4r2`).
    Northframe registers every `@fastify/static` mount with `wildcard: true`
    (media, public release and admin hosts), so `@fastify/static` does not use
    its `glob`-based explicit route enumeration path; the auditor's available
    fix is a breaking downgrade to `@fastify/static@7.0.4`. This is recorded as
    a dependency follow-up rather than forced into this editor patch.
- The two editor interaction fixes are covered by unit tests and production
  build/type checks; no fresh browser interaction session was run as part of
  this patch release.

## Upgrade and release operations

- Workspace versions, `package-lock.json`, `/api/v1/health`, MCP server
  metadata and the admin version page are aligned to `0.1.2`.
- Release operations completed on 2026-12-31:
  1. release commit merged into `main` and pushed to Gitea/GitHub;
  2. annotated `v0.1.2` tag pushed to both remotes and GitHub/Gitea Releases
     published (not prereleases);
  3. production/demo admin + service rebuilt and restarted with the updated
     `packages/editor` sources; `/api/v1/health` and the version page report
     `0.1.2`, public/admin pages and new assets return 200, and private tools
     overlay integrity is unchanged;
  4. README/Wiki current-release text and the operational handoff record
     updated.

## Not included / known limitations

See `docs/RELEASE_NOTES_v0.1.0.md` and `docs/RELEASE_NOTES_v0.1.1.md` for
previously listed limitations. Unchanged limitations include: MCP default-off,
legacy VanBlog retained for rollback, offsite backup destination pending owner
decision, no zero-downtime deployment, wide-desktop only dynamic background,
lightweight private runtime shell, single-admin authentication (no multi-user
RBAC/guest authors), restart required after SQLite backup restore, and
real-device iOS/Android editor IME checks remaining follow-up validation.
