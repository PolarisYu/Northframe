# Authoring console

Status: phases A–F are implemented on `dev` / `main`, shipped in
`v0.1.0` and maintained in the `v0.1.1` / `v0.1.2` / `v0.1.3` patches (shell, inventory,
in-place article editing with revisions, media
library, build-time site settings, comments and guestbook, backups/release
history/audit log, statistics and version info).

The console is a Vite SPA served only on `NORTHFRAME_ADMIN_ORIGIN`. It talks to the
Fastify service with a session cookie and a per-session CSRF token; every mutation
is admin-host only, rate limited, and audited by the existing auth layer.

## Current capabilities

- Login / logout, session refresh across tabs, credential rotation
- Overview workspace: article/draft/media/reading counts, recent updates, release
  and settings status, account/MCP status
- Account settings: change the console username/password with current-password
  verification; environment credentials remain the recovery source
- Aggregate reading statistics dashboard: summary metrics (total/average/top views),
  top-article horizontal bars, site content composition card with an article
  visibility/drafts donut plus a tag-share donut (top 5 tags + 其他标签 by linked
  article count) and taxonomy/media facts, category distribution bars, comment
  moderation donut, and the full per-article detail table;
  `/api/v1/admin/stats` also returns category/tag aggregates and publication
  metadata for the charts
- Version info page (`#/about`): Northframe and Northframe Editor version cards,
  workspace package versions, direct open-source dependencies (versions, licenses,
  roles) and design-reference projects, third-party attribution links, current
  release summary and decorative local inline-SVG logos (no external image/script
  requests)
- Northframe Editor (`@northframe/editor`) in the unified article editor for
  both published articles and server drafts (the former standalone Editor Lab
  page was removed): block-aware inline instant editing without a confirm step,
  shared public-template preview, soft-wrapped Markdown source/preview split
  without the preview TOC rail, anchor-based scroll sync aligned at
  content-relative block tops, browser recovery,
  auto/manual layout switching, shared public-template previews
  (`@northframe/article-view`) for all five templates, shell-level fullscreen,
  and a single-column `编辑 / 公开预览` switch on narrow/mobile screens
- Versioned server drafts in the 文章 view: list/create/open/save/delete with
  `If-Match` conflict detection, public/private promotion with conflict handling,
  and draft rides the same metadata/template/cover form as published articles
  (draft saves tolerate incomplete metadata; strict validation runs on promote)
- Article inventory with 已发布 / 草稿 / 全部 tabs (all mixes drafts with a
  「草稿」 badge), search, category filter and sorting, 「新建文章」 (creates a
  server draft and opens the editor), duplicate to draft, unpublish to draft and
  draft deletion
- Public and private media upload; referenced-safe deletion
- Self-hosted comments and guestbook with pending-first moderation, replies,
  blocklist, honeypot/minimum-time and rate limiting
- Operations: streamed tar.gz backups with SHA-256 verification and safe
  restore, scheduled automatic backups with retention, archived release history
  with direct rollback, mutation audit log
- About profile (avatar, display name, tagline, Markdown bio, social platform
  logos) and optional public pages (friend links, projects, now, books & media,
  resource directory, changelog) configured in site settings
- Publish build, status polling and rollback
- Article inventory with search, category filter, sorting and live links
- **In-place article editing (phase B)**: Northframe Editor body editor, metadata form, ETag
  conflict detection, revision snapshots with view/restore, duplicate to draft,
  unpublish to drafts and delete to `content/trash`
- **Cover field**: manual path, media-library picker (includes migrated media) and
  drag-and-drop upload that stores WebP and fills the path
- **Console toast flyouts**: Windows 8-inspired top-right slide-in notifications
  with tone marker, close button, auto-dismiss progress bar, hover/focus pause
  and optional action buttons. Shared through `useToast()`/`ToastProvider` and
  wired into editor saves (including `Ctrl+S`), image/cover uploads, publish,
  media, comments, settings, backups, article inventory, account/MCP actions,
  login success, explicit logout, idle auto-logout and logout failures.
  Public builds are silent and bundle no audio files; sound playback is only
  enabled when the host supplies URLs through the `ToastProvider` `sound` prop
  or a same-origin runtime script setting
  `window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds`. See
  `apps/admin/public/admin-config.example.js` for the JSON shape
  (`enabled`, `volume`, `default`, `info`, `success`, `warning`, `error`,
  `events`; tone/event values are strings or arrays of same-origin URLs).
  `events` maps named event keys (such as `login` and `logout`) to dedicated
  sounds; login success and explicit/idle logout notifications use `login` /
  `logout` and fall back to their toast tone when no event sound is set. The
  admin CSP allows same-origin `media-src`, so host-owned sounds can be placed
  in the admin public assets without entering the public repository.

### Optional notification sounds

The admin SPA does not ship any sound assets. To enable custom sounds on your
own deployment (for example private audio you are allowed to use):

1. Copy `apps/admin/public/admin-config.example.js` to your deployment's admin
   public directory as `admin-config.js`, or mount a same-origin `/admin-config.js`.
2. Put the audio files under the admin static assets (for example
   `apps/admin/public/sounds/`) and update the URLs/volume in `admin-config.js`.
3. Add `<script src="/admin-config.js"></script>` before the app module script in
   the admin `index.html` (private host override; CSP requires same-origin
   scripts, so no inline script is used). The script must set
   `window.__NORTHFRAME_ADMIN_CONFIG__ = { toastSounds: { ... } }`.
4. Rebuild the admin SPA. If the config is missing, the console stays silent.

Programmatic hosts can instead render `<ToastProvider sound={config}>` around
the app and pass the same `ToastSoundConfig` object.

### Demo mode (shared credentials + server-side write restrictions)

When admin credentials are intentionally published for a public demo, enable
server-side demo restrictions with `NORTHFRAME_DEMO_MODE=true`:

- Reads remain available (posts, drafts, media inventory, comments, settings,
  backups list, audit, stats, version, account overview, publish status) except
  backup archive downloads, which are denied.
- Only authenticated `demo-` prefixed draft `PUT`/`DELETE` operations are allowed
  as content writes (at most 10 `demo-` drafts; create/update/delete still use
  the normal CSRF and `If-Match` rules). Published posts, revisions, unpublish,
  delete, promote/promote-private, site settings, media upload/delete/metadata,
  comments moderation/blocklist, backups, publish build/rollback, account
  security, sessions, MCP tokens/approvals and other writes are rejected with
  HTTP 403 and a clear Chinese error message.
- Public comment/guestbook submissions are also rejected in demo mode to avoid
  unmoderated spam queues; reading comments and public view counters continue
  to work normally.
- Optional owner operations (for example the local demo publish script) can
  bypass the demo restrictions by sending the exact secret header
  `x-northframe-owner-key` matching `NORTHFRAME_DEMO_OWNER_KEY` (minimum 16
  characters; keep the key in the deployment's `.env.production`, never in
  Git). Without a configured key, no bypass is possible.
- The admin login screen can clearly disclose shared demo credentials and
  limitations through the optional same-origin runtime config
  `window.__NORTHFRAME_ADMIN_CONFIG__.demo`:
  - `enabled`, `title`, `notice`, `username`, `password`, `limitations`
    (string array) and `adminUrl`; when configured, the login form is
    prefilled and the same notice/limitations banner appears while signed in.
  - Public builds ship no demo credentials or audio; configure this only in
    the demo deployment's private `admin-config.js`.

## Phase A — shell and inventory (done)

- Persistent left navigation: 概览 / 文章 / 媒体 / 评论 / 设置 / 发布 / 备份 / 审计 / 统计 / 版本信息,
  with hash routes (`#/posts`, `#/drafts/<slug>`, `#/posts/<slug>`) so a refresh
  keeps the view; the former `#/editor` Editor Lab hash redirects to `#/posts`
- `GET /api/v1/admin/posts`: admin-only, `no-store`, reads the public content root
  on every request so a finished publish is visible without a restart
- Read-only list by design: no editing yet, and the UI says so

## Phase B — article lifecycle (implemented)

- `GET /api/v1/admin/posts/:slug` returns the raw Markdown and its SHA-256 digest
- `PUT` requires `If-Match`; the server validates the exact bytes with the public
  schema under the real `<slug>.md` name before touching anything, snapshots the
  previous file to `content/revisions/<slug>/<ISO>.md` (newest 20 kept), then
  atomically replaces the file. The console compresses large save bodies
  (`Content-Encoding: gzip`, 16 KiB threshold); only this route accepts gzip,
  counts decompressed bytes against its body limit and rejects other encodings
  with 415, while plain JSON saves remain supported.
- `POST …/unpublish` moves the article into the drafts root (create-only, never
  overwriting an existing draft) and removes the public source
- `DELETE` moves the file to `content/trash/<ISO>-<slug>.md` and requires
  `If-Match`, so a stale tab cannot delete newer content
- Console: an article editor with the canonical front-matter form (title, summary,
  category, tags, cover, cover crop position, template, visibility, top), a
  block-aware Northframe Editor body editor with the shared public renderer,
  dirty tracking, `Ctrl/Cmd+S`,
  a conflict banner with reload, inline unpublish/delete confirmations, and a
  revision list with view/restore
- Revision endpoints: `GET …/revisions` (newest first, 100 max), `GET
  …/revisions/:name`, and `POST …/revisions/:name/restore` (current digest via
  `If-Match`, snapshots the current file before restoring)
- Duplicate: the list copies an article into a new draft (`slug` + `（副本）`
  title) through the existing draft API; no new server route
- Cover: manual path, media-library picker, and drag-and-drop upload (JPEG/PNG/
  WebP/AVIF/GIF → WebP via the existing upload pipeline)
- Cover crop position: when a cover is set, the editor shows a draggable preview
  card plus accessible X/Y range sliders (`-50..50`, centre-relative) with a reset
  action. Values are stored as optional `coverPosition` front matter; zero/zero is
  omitted so existing files stay unchanged. Article list/public-page links use the
  configured `publicOrigin`, never the admin hostname.
- `GET /api/v1/admin/media/library`: read-only inventory that also lists migrated
  media outside the content-addressed layout (used by the cover picker)

Saving only changes the source; the console offers "保存并发布" which jumps to the
publish view, because the static site is rebuilt from the content tree.

Acceptance (verified end to end against a temporary content copy): opening a post
is not immediately dirty, a save updates the file, writes one revision and the
revision list refreshes, an external edit produces a 409 with a reload action,
viewing and restoring a revision works (the pre-restore version is snapshotted),
the media picker lists migrated media and fills the cover, dropping a PNG uploads
and fills the cover, unpublish creates the draft and removes the source, delete
lands in the trash folder, and duplicate creates a new draft with a rewritten
slug.

## Phase C — media library

- Thumbnail grid using the existing 960 px derivatives (no extra decoding)
- Search, sort, public/private tabs, storage usage per item and in total
- Multi-file and drag-and-drop upload; paste-to-upload in the editor
- Copy URL / Markdown / HTML with the current dimensions
- Editable alt text and caption stored in a sidecar metadata file
- Reference locations, orphan scan, and bulk cleanup of unreferenced files

Implemented (2026-12-14): the read-only `media/library` endpoint, the cover picker
built on it, and the standalone **媒体** page. It lists public uploads and migrated
VanBlog media plus a private-media tab, uses each photo's 960 px derivative for the
grid when available and lists large underived originals with lazy-loaded previews
so no migrated file is hidden; the grid renders 60 items at a time with a "load
more" control. The page supports multi-file and drag-and-drop upload, search and
sort, per-item and total storage, dimensions, copy URL/Markdown/HTML, editable
alt/caption stored in `storage/media-library.json` (outside the served media root),
reference locations, an orphan scan (including `content/site.yaml` assets), and
confirmed deletion that re-checks references server-side. The article editor's
Northframe Editor upload handler accepts multiple files and paste/drop upload. Alt/caption
metadata and the reference scan cover both stores; private thumbnails are served
only through an authenticated admin route. Bulk cleanup is limited to files
reported as unreferenced and is confirmed in the UI.

## Phase D — site settings

Status: implemented and verified on `dev` and staging (2026-12-14). Settings
remain build-time input, not runtime database state.

- `content/site.yaml` is validated by the shared `@northframe/content/site`
  Zod schema. The build resolves `NORTHFRAME_SITE_SETTINGS_PATH` first, then
  `<public content root>/../site.yaml`; the example tree uses
  `examples/content/site.yaml`. A missing file falls back to defaults that
  reproduce the current public site's name, description, navigation, footer,
  title template, colours and RSS copy verbatim.
- `GET/PUT /api/v1/admin/site-settings` is admin-host only, uses the session
  and CSRF protection on writes, is `no-store`, body-bounded and rate-limited.
  Reads reject symbolic links and files above 64 KiB. Saves use a SHA-256
  digest with `If-Match`; stale writes return 409 with the current digest.
  Writes are serialized and replace the file atomically.
- The console's **设置** view covers identity (name, description, logo,
  favicon), navigation, footer text/credit/copyright/links/ICP, SEO defaults
  (title template, description, author name, default image), social links,
  separate light/dark accent colours, and the optional **动态背景** section
  (enable switch, built-in preset, palette, first-visit default, fixed-position
  toggle variant and caption; automatic display is home-only, inner pages fade
  out with the pixel dissolve and can still be reopened manually). It includes
  a field-level change preview,
  save, a "save and publish" hand-off to the publish view, and the shared media
  picker for logo, favicon and the SEO image. Dynamic background details live in
  `docs/DYNAMIC_BACKGROUND.md`.
- Saving only changes `content/site.yaml`; the public site is rebuilt and
  promoted as a separate step. The console does not mutate the live release.
- The web build reads `NORTHFRAME_SITE_SETTINGS_PATH` on the server and bakes
  the settings into the layout (brand, navigation, footer and accent variables),
  metadata (title template, description, author, favicon, canonical URLs, and
  Open Graph/Twitter cards on every page) and RSS. SEO images default to the
  committed `/og-default.png` 1200×630 card; SVG `seo.image` or article covers
  fall back to the next raster image and then the default. JSON-LD emits
  `WebSite`/`Person` site-wide and `BlogPosting`/`BreadcrumbList` on posts.
- Analytics is **not enabled**. `analytics.snippetId` is only a restricted
  placeholder identifier; no third-party script or beacon is loaded and the
  production CSP is unchanged.
- Private-article runtime pages (`apps/service/src/private.ts`) are not
  connected to these settings in this phase; they keep their existing shell.

## Admin account, overview and MCP

Implemented on `dev` (2026-12-14):

- **Overview** is the first navigation item. `GET /api/v1/admin/overview` returns
  live public/unlisted/draft counts, categories/tags, public/private media counts
  and bytes, aggregate views, current/previous release, five recently updated
  posts, site-settings state, account source and capability flags. The console
  renders metric cards, a recent-update list, release/settings facts, account/MCP
  facts and compact capability chips.
- **User menu**: the header shows a square Windows-8-style default user tile, the
  username and a chevron. Clicking it opens a dropdown with 用户设置, 站点设置 and
  注销. Logout is no longer a separate header button.
- **用户设置** (`#/account`): `GET/PUT /api/v1/admin/account`. Updates require the
  current password, CSRF, the admin hostname and an account-specific rate limit.
  A single form can change the username, the password, or both. Saving revokes
  every session and clears the cookies, so the user must log in again.
- Credential precedence: environment credentials are the bootstrap and
  recovery source. The first console change writes a single row to
  `admin_account` in SQLite; this row then takes precedence. Changing either the
  environment username or password hash clears the row on the next service start,
  restoring environment access. The account page states this explicitly.
- **关于页面与社交平台**：`about` 配置包含作者头像（公开 `/media/...` 或 HTTPS URL，
  可在媒体库选择）、显示名称（留空使用 SEO 作者名称）、标语和 Markdown 个人介绍；
  `social` 链接支持平台类型选择与自动识别，关于页以平台 logo + 文字展示。
- **可选页面**：`pages` 配置控制友链、项目、近况、书影音、资源导航、更新日志六个静态
  页面（默认全部关闭）。启用后自动加入顶部导航（已有同路径导航时不重复）和 Sitemap，
  关闭时不生成公开页面；页面标题、简介、分组与条目均在设置页编辑，沿用站点设置的
  `If-Match` 冲突检测、差异预览、YAML 预览和保存/发布流程。详见 `docs/ROADMAP.md`
  Phase 4.8。
- **MCP (M0–M3 + public media read, public since `v0.1.0-beta.2`)**: the account page shows
  enabled/pepper status, creates least-privilege bearer tokens (public/drafts/
  media/publish/rollback scopes, 1–90 day expiry), reveals the secret once, lists
  metadata/last-used/expiry and revokes with inline confirmation. Tokens are
  HMAC-hashed with `NORTHFRAME_MCP_TOKEN_PEPPER`; no secret is stored or
  re-displayed. The same page shows the human approval queue for
  `publish:run`/`release:rollback` requests with action/token/target/times and
  inline approve-execute/reject controls. Protocol tools remain disabled unless
  `NORTHFRAME_MCP_ENABLED=true`; `docs/MCP.md` is the source of truth.

Tests cover the summary/overview shape, wrong current password, short password,
invalid username, successful username+password change, old session and old
password rejection, environment recovery, CSRF, anonymous and public-host access.

## Phase E — comments and guestbook (implemented 2026-12-15)

Runtime writes use the service and SQLite; static pages fetch the same-origin API.

- SQLite `comments` table: id, page slug, nullable parent id, author, optional
  https website, body, status (`pending`/`approved`/`rejected`), created_at,
  reviewed_at. `comment_blocklist` stores admin-managed terms.
- IP addresses are never stored. A random salt in `admin_metadata` keys an
  in-memory HMAC for rate limiting only.
- Public `GET /api/v1/comments?page=…` returns approved comments for a public
  article slug or `guestbook` only; `cache-control: no-store`.
- `POST /api/v1/comments` validates page existence, author/body/website/parent,
  enforces a 2.5 s minimum submit time, honeypot, per-page/IP and global IP
  rate limits, and defaults to `pending`. Blocklist hits are stored as
  `rejected`. Honeypot submissions return a generic 202 without writing.
- Admin `GET /api/v1/admin/comments`, `PATCH /:id`, `POST /bulk` (approve,
  reject, delete) and `GET/PUT /blocklist` require admin host, session and CSRF.
- Console **评论** view has pending/approved/rejected/all tabs with counts, page
  filter, select/bulk actions, per-item approve/reject/delete, and blocklist
  editor. Overview shows pending/approved comment counts.
- Public article pages append the `Comments` client component; `/guestbook/`
  reuses the same storage with page key `guestbook`. The default navigation and
  `examples/content/site.yaml` include 留言板; existing real `site.yaml` files can
  add it through 设置. Bodies render as React-escaped plain text with preserved
  newlines; website links are accepted only as `https://` and use
  `rel="noopener noreferrer nofollow"`.
- Threads show approved replies; replies can target approved comments on the
  same page. Bodies are never rendered as HTML.

## Phase F — operations (implemented 2026-12-15)

- **Backups**: `GET/POST /api/v1/admin/backups` creates a streamed `.tar.gz`
  containing `content/`, `storage/media/`, `storage/private-media/`,
  `storage/media-library.json` and a SQLite `VACUUM INTO` snapshot. A sidecar
  manifest records file counts, sizes and SHA-256; `GET …/:id/download`,
  `POST …/:id/verify` and `DELETE …/:id` are admin-only (`POST/DELETE` require
  CSRF). The console **备份** view lists, creates, downloads, verifies, restores
  and deletes archives. Limits: 20,000 files / 1 GiB extracted restore, 256 MiB
  database snapshot. `GET /api/v1/admin/backups` also returns the schedule
  (`enabled`, `intervalHours`, `retention`, `lastBackupAt`, `nextRunAt`).
- **Scheduled backups and retention (2026-12-20)**: production defaults to an
  automatic backup every 24 hours (`NORTHFRAME_BACKUP_SCHEDULE_HOURS`, `0`
  disables) keeping the newest 7 archives (`NORTHFRAME_BACKUP_RETENTION`);
  development/test default off. Each manifest records its `trigger`
  (`manual`, `scheduled`, `safety`). Scheduled runs skip while a restore,
  pending restart or manual backup is active, record audit `backup.create` with
  actor `scheduler`, and prune older archives plus sidecars beyond the retention
  window (newest archive is never deleted). Offsite copy guidance and the
  restore maintenance-window procedure are in `docs/DEPLOYMENT.md`.
- **Restore**: archive checksum is verified first, then a safety backup is
  created. Path traversal, symlinks, non-file tar entries and unknown archive
  prefixes are rejected before extraction. `content/` and media directories are
  swapped atomically; the SQLite snapshot is staged as
  `storage/northframe.db.restore-pending` and applied on the next service start
  before SQLite opens, so the live WAL database is never overwritten in place.
  The API reports `restartRequired`.
- **Release history**: `release.json` retains up to four older release entries
  and their directories under `releases/history/<id>`. Promotion archives the
  previous release; `POST /api/v1/admin/publish/rollback` accepts an optional
  `releaseId` (12 lowercase hex chars) to restore any archived release, while
  the existing no-body call still swaps the previous release. The publish panel
  lists history with per-release rollback confirmation.
- **Audit log**: `audit_log` stores only actor, action, target and timestamp
  (pruned to the newest 5,000 entries). Mutations across auth/account, articles,
  revisions, drafts, media, site settings, comments, publish/rollback, backups
  and restore call the audit helper; request bodies, passwords, comment bodies
  and media contents are never recorded. `GET /api/v1/admin/audit` supports
  `action`, `limit`, `offset`; the console **审计** view shows and filters it.

## UI consistency review — 2026-12-14

A full console review covered the article inventory/editor, media library/picker,
settings, overview, publish, statistics and the then-separate Editor Lab (removed
2026-12-24, now the unified articles editor), in light and dark themes.
Static review was performed by DeepSeek V4.1 Flash (`opencode-go`; the Volcano
provider quota was exhausted), with browser verification on staging.

Fixed in `7926ee5`, `45a9675` and `689d704`:

- Authenticated workspaces now share the compact inventory rhythm instead of a
  70 px marketing heading and `12vh` gutter. The media view has its own 1440 px
  wide layout; overview cards auto-fit all five capabilities.
- `.panel-note` and `.editor-loading` belong to the eager console stylesheet, so
  hints no longer change after lazily opening Editor Lab. Media search inputs
  match the 13 px toolbar typography.
- Explicit `.is-primary` actions replace position-based selectors; buttons have
  shared hover/disabled treatment. Destructive actions use `--danger`, unsaved /
  conflict / publish states use warning/success/danger as appropriate, and
  duplicate conflict/error announcements were removed.
- The statistics table has a horizontal scroll container and tabular numeric
  alignment. Disclosure metrics and mobile 44 px hit targets are aligned.
- The media picker is an `aria-modal` dialog with focus trapping, Escape close,
  background scroll locking and focus restoration. Navigation uses
  `aria-current`, media selection `aria-pressed`, and save/publish states have
  live regions; a skip link is available.
- Article and workbench editors use the shared Northframe tokens and follow both
  system theme and `data-theme` changes instead of reading the theme only once.

Follow-up pass (2026-12-15):

- Revision restore, duplicate-article slug input and bulk orphan cleanup no
  longer use native `confirm`/`prompt`; each has inline confirmation/input.
- The app bar owns the console theme control (system/light/dark); the editor
  surfaces inherit CSS tokens so theme changes apply immediately.
- Forced-colors rules cover navigation, selected media, status badges and danger
  actions.

Editor Lab shell refresh (2026-12-15, `6da755c` / `2319cab`, historical — Editor
Lab was removed on 2026-12-24 in favor of the unified article editor):

- Top bar now has only 保存草稿, 发布 ▾ and 更多 ▾; long-document generation,
  reset, export and publish transitions moved into disclosure menus.
- Left panel switches 文档 / 媒体; right panel switches 信息 / 预览. Template
  selection and image ownership live in 信息; layout lives in the status bar.
- Theme control lives only in the app bar; editor surfaces inherit the same
  `data-theme` tokens and no longer own a duplicate global theme button.
- Panel shell uses the shared Northframe gutter and compact typography; mobile
  drawers and backdrop remain.

Deliberately left as follow-up design debt, **not** represented as fixed:

- Tab arrow-key behavior, remaining label semantics and complete `--space-*`
  token adoption need a separate pass. Legacy Cherry/CodeMirror files and CSS
  (`cherry-workbench.css`, `editor-lab.css`, `codemirror-editor.tsx`,
  `cherry-workbench.tsx`, etc.) were removed on 2026-12-16; the Editor Lab
  workbench shell (`northframe-workbench.*`, `workbench.css`,
  `editor-workbench.css`) was removed on 2026-12-24 when draft/new-article
  editing moved into the 文章 view. Browser screenshots were captured at 1000 px,
  so real 360 px device review is still required even though mobile CSS rules
  exist.
- Image ownership and template controls are only in the right 信息 panel; a
  subsequent pass can surface draft/author metadata there too.

## Unified article editor — Editor Lab removed (2026-12-24)

The standalone Editor Lab experiment page was removed. Both editing modes now
live under the 文章 view and share `apps/admin/src/article-editor.tsx`:

- `#/posts` lists published articles and drafts with 已发布 / 草稿 / 全部 tabs;
  全部 merges both lists by updated time and marks drafts with a 「草稿」 badge.
  「新建文章」 asks for a slug, creates the initial server draft
  (`starterDraftDocument`) and opens `#/drafts/<slug>`; duplicating a published
  article opens the new draft editor directly.
- `#/posts/<slug>` edits a published article (unchanged revisions, save &
  publish, unpublish, trash). Unpublish moves the article to drafts and opens
  the draft editor for the same slug when available.
- `#/drafts/<slug>` edits a server draft: save uses `putDraft` with
  `If-Match`/`DraftSaveConflict` reload state, save tolerates incomplete front
  matter, while 转为公开 (two-step confirm + `PromoteConflict` overwrite) and
  转为私密 (12–256 char reader password) validate the full public fields first;
  draft deletion uses `DELETE /api/v1/admin/drafts/:slug` with `If-Match`.
- IndexedDB local recovery moved from Editor Lab into the unified editor:
  `apps/admin/src/editor/recovery.ts` schema 2 is keyed `post:<slug>` /
  `draft:<slug>`, stores content, timestamp and base digest, restores unsaved
  changes on reload, and is cleared on clean load/save; legacy
  `northframe-editor-lab` records are ignored. Conflict reload explicitly
  discards local recovery.
- Removed with Editor Lab: `editor/northframe-workbench.tsx`, its three CSS
  files, `editor/index.ts`, the synthetic long-document generator/test, and
  the duplicate workbench media/documents drawer (the console 媒体 view and
  `MediaPicker` cover media management and uploads).
- Routing is unit-tested in `apps/admin/src/admin-routes.test.mjs`; recovery
  schema in `editor/recovery.test.mjs`; starter draft Markdown in
  `article-document.test.mjs`.

## Decisions

| Topic | Decision |
| --- | --- |
| Editing published posts | Edit in place with revision snapshots, not draft-then-promote |
| Comments | Self-hosted in the existing SQLite service, not a third-party widget |
| Category/tag rename | `content/taxonomy.yaml` display aliases by default; a separate dry-run "rewrite" tool for true renames |
| Settings storage | File-based and rebuild-applied, never runtime database reads |
| Deletes | Move to a trash directory; hard delete only from an explicit cleanup action |

## Security requirements

Every mutation keeps the current rules: admin hostname only, session + CSRF,
bounded body sizes, per-action rate limits, atomic writes with symlink guards,
and no secrets or real content in Git. Comments add their own limits and never
persist raw IP addresses. Publishing remains a separate, explicit action that
only ever targets Northframe's own release directory.

## Not in this phase

- Multi-user roles and collaborative editing
- A plugin system or arbitrary admin JavaScript
- Comment email notifications and spam scoring beyond the rules above
- Any change to the legacy VanBlog deployment or data
