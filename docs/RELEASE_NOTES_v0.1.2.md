# Northframe v0.1.3 release notes

Status: **released as `v0.1.3` on 2027-01-02.** Patch release following
`v0.1.2`; full feature highlights from the first stable release are archived in
`docs/RELEASE_NOTES_v0.1.0.md`, and the `v0.1.1` / `v0.1.2` patch notes in
`docs/RELEASE_NOTES_v0.1.1.md` / `docs/RELEASE_NOTES_v0.1.2.md`.

## Patch highlights

### Long-article editor responsiveness

- **Symptoms**: editing a long pinned article in the admin Northframe Editor
  lagged by 2–3 seconds per keystroke near the end of the document.
- **Root cause**: a 735-block, ~2,035-line fixture showed three compounding
  costs on every keystroke:
  - instant mode re-rendered every block through the full Markdown / KaTeX /
    syntax-highlight pipeline (Node SSR benchmark ~2.2s for all blocks; browser
    instrumentation counted 734 `renderMarkdown` calls on entering a block and
    4,404 calls across six keystrokes);
  - the admin preview rebuilt its table of contents with a whole-document
    `prepareMarkdown()` parse every keystroke (about 120–200ms per edit);
  - split/source mode rebuilt all syntax-highlight tokens and all hidden
    line-measurement DOM spans on every keystroke, and line-based block IDs
    remounted untouched preview blocks when edits inserted or removed lines.
- **Fix (`@northframe/editor` commit `8687bbf`)**:
  - preview blocks are memoised by content and adapter renderer; content-based
    React keys keep untouched blocks mounted across line inserts/removes, while
    the active block keeps its block id so the controlled inline textarea never
    remounts;
  - `highlightMarkdownLines()` groups lossless source tokens per line with fence
    state, source mode memoises highlight lines, and the hidden line-measurement
    mirror/gutter only updates changed line boxes for same-line-count edits
    (width and line-count changes rebuild as needed);
  - `ResizeObserver` is created once instead of being torn down on each value
    change.
- **Fix (Northframe admin preview)**:
  - `apps/admin/src/editor/preview-toc.ts` / `preview-toc-core.ts` build the
    preview TOC incrementally from already-parsed editor blocks, caching h2/h3
    headings per block and pruning superseded draft keys without evicting any
    key still present in the document;
  - preview date formatting reuses a module-level `Intl.DateTimeFormat`.
- **Browser verification**: temporary Vite + Chrome headless fixture (85,139
  characters, 735 blocks; not committed):
  - instant mode block activation and six keystrokes triggered **0**
    `renderMarkdown` calls (down from 734 and 4,404);
  - split mode rendered only the edited block per input (7 calls across six
    characters plus a newline);
  - incremental TOC collection measured about **0.2ms** per keystroke versus
    120–200ms for the whole-document parse;
  - 2,034 wrapped-line gutter heights matched the hidden mirror with 0
    mismatches on both incremental and newline-rebuild paths; source scrolling
    drove preview scroll synchronisation and no runtime errors were observed.

### MCP approval settlement test stability

- The service test `failed MCP publish builds mark the approval failed after
  settlement` could observe the publish state as `failed` a tick before the
  asynchronous `onSettled` callback recorded the terminal approval status,
  making full-suite runs flaky under CPU load. The test now polls the approval
  until it leaves `approved` before asserting `failed`; no production behavior
  changed.

### Release maintenance

- Workspace/application versions are bumped from `0.1.2` to `0.1.3` (root,
  `@northframe/admin`, `@northframe/service`, `@northframe/web`,
  `@northframe/content`, `@northframe/ui`, `package-lock.json`,
  `/api/v1/health`, MCP server info and the admin version page); standalone
  `@northframe/editor` and `@northframe/article-view` remain `0.1.0`.
- `docs/RELEASE_NOTES.md` now tracks `v0.1.3`; `v0.1.2` notes are preserved in
  `docs/RELEASE_NOTES_v0.1.2.md`. README/README_EN, `SECURITY.md`,
  `docs/DEPLOYMENT.md`, `docs/ADMIN.md`, `docs/DEVELOPMENT.md`,
  `docs/ROADMAP.md`, `docs/VANBLOG_MIGRATION.md`, `docs/NORTHFRAME_EDITOR.md`
  and the public Wiki current-release status are aligned to `v0.1.3`.
- No content, media, SQLite schema or environment migration is required from
  `v0.1.2`; optional MCP/OIDC remain default-off and existing configuration is
  compatible.

## Verification

- `npm run typecheck` — passed for all workspaces.
- `npm test` — **348/348** passed (root 3, admin 56, service 145, web 100,
  content 17, editor 27).
- `npm run test:production-build` — passed: **634** public artifact files,
  13 canaries, no private/draft leaks or sourcemaps, design-preview routes and
  assets excluded.
- `npm audit --omit=dev` — **7 advisories (3 low, 4 moderate, no high or
  critical)**:
  - existing 3 low entries from the nested
    `remark-math -> micromark-extension-math -> katex` parser dependency
    (`GHSA-238p-pmpm-9mq7`); direct rendering uses `katex@0.19.1` with
    `trust: false`; do not apply the forced downgrade;
  - existing 4 moderate entries in
    `@fastify/static@11.0.0 -> glob@14.0.7 -> minimatch@11.0.10`
    (`GHSA-c2rc-mfgr-7g6v`, `GHSA-hp5p-9wvv-f553`, `GHSA-ph72-6qx5-m2gq`,
    `GHSA-w4g8-mp59-hhc3`, `GHSA-p9q2-3w37-w9wr`, `GHSA-49wm-jrhm-7jr8`,
    `GHSA-2mvf-44v5-7m6v`, `GHSA-69rp-mmxg-f33g`, `GHSA-x3pc-7mcg-p4r2`).
    Northframe registers every `@fastify/static` mount with `wildcard: true`
    (media, public release and admin hosts), so `@fastify/static` does not use
    its `glob`-based explicit route enumeration path; the auditor's available
    fix is a breaking downgrade to `@fastify/static@7.0.4`. This is recorded as
    a dependency follow-up rather than forced into this editor patch.
- Long-article performance was verified with unit/type/build checks plus the
  temporary browser fixture described above; the fixture and benchmark files
  were removed afterwards and did not enter the repository.

## Upgrade and release operations

- Workspace versions, `package-lock.json`, `/api/v1/health`, MCP server
  metadata and the admin version page are aligned to `0.1.3`.
- Release operations completed on 2027-01-02:
  1. release commit merged into `main` and pushed to Gitea/GitHub;
  2. annotated `v0.1.3` tag pushed to both remotes and GitHub/Gitea Releases
     published (not drafts or prereleases);
  3. production/demo admin + service rebuilt and restarted with the updated
     version metadata and editor sources; `/api/v1/health` and the version page
     report `0.1.3`, public/admin pages and new assets return 200, and private
     tools overlay integrity is unchanged;
  4. README/Wiki current-release text and the operational handoff record
     updated.

## Not included / known limitations

See `docs/RELEASE_NOTES_v0.1.0.md`, `docs/RELEASE_NOTES_v0.1.1.md` and
`docs/RELEASE_NOTES_v0.1.2.md` for previously listed limitations. Unchanged
limitations include: MCP default-off, legacy VanBlog retained for rollback,
offsite backup destination pending owner decision, no zero-downtime deployment,
wide-desktop only dynamic background, lightweight private runtime shell,
single-admin authentication (no multi-user RBAC/guest authors), restart
required after SQLite backup restore, and real-device iOS/Android editor IME
checks remaining follow-up validation.
