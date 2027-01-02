# Northframe roadmap

These phases were developed while the legacy VanBlog instance remained the
production baseline. The owner-approved production cutover was executed on
2026-12-20; the legacy VanBlog instance and data are retained as a rollback
target during the observation period.

## Status snapshot — 2027-01-02

This file keeps the original phase notes as a chronological record; current
public release status is maintained in `README.md` and `docs/RELEASE_NOTES.md`.
Private operational handoffs and local-environment runbooks are kept outside
this repository.

Implemented and verified: Markdown-only static public site, authenticated admin
console (unified `@northframe/editor` article/draft editor with 已发布/草稿/全部
tabs and published-article revisions; the former Editor Lab page was removed),
versioned drafts, media library with private media and reference scanning,
password-protected articles, comments, site settings, backups/restore,
aggregate stats, audit log, scanned atomic publish/rollback, plus optional TOTP
MFA with recovery codes, WebAuthn passkeys, generic OIDC SSO, configurable idle
session expiry and active session management.
The security hardening pass (route-scoped Origin isolation, bounded limiters,
transactional backups, CSP hashes and output isolation) is complete and
released in `v0.1.0`; the release-audit hardening is included in `v0.1.0`.
`v0.1.0` was released on 2026-12-25 as the first stable release (`main`,
annotated tag, GitHub Release and production/demo cutover). The `v0.1.1` patch
was released on 2026-12-25 to fix mobile public-header auto-hide after touch
navigation, the `v0.1.2` patch was released on 2026-12-31 to fix split-view
preview scroll alignment and empty new-paragraph Backspace focus fallback in
Northframe Editor, and the `v0.1.3` patch was released on 2027-01-02 to improve
long-article editor performance (memoised preview blocks, incremental preview
TOC cache, per-line source highlighting and incremental line measurement). MCP M0–M3 plus
`media:read` are merged into the public baseline, remain default-off
(`NORTHFRAME_MCP_ENABLED=false`) and require human approval for
publish/rollback. Phase 4.6 P0 scheduled backups/retention and the
disposable-host restore drill are done; the owner-approved production cutover
to `v0.1.0-beta.4` was executed on 2026-12-20, and `v0.1.3` now serves
production while the legacy VanBlog instance and data remain intact as a
rollback target during the observation period. The offsite copy helper
(`npm run backup:offsite`) is implemented; the offsite location/credentials
remain pending owner decision. Real-device IME/keyboard checks and any
legacy-blog decommissioning still require separate owner approval. See
`docs/IR_EDITOR.md`, `docs/PUBLISH.md`, `docs/DEPLOYMENT.md`,
`docs/BETA_RELEASE.md` and `docs/RELEASE_NOTES.md` for current details.

## Phase 1 — local static vertical slice

- Metro × NextMe home, archive, article, search, about, and custom tools pages
- Dedicated local design-lab routes for technical, editorial, research, photography, and project-log templates
- Strict YAML/content schemas and separate public/private/draft demo stores
- Restricted Markdown rendering and raw-HTML sanitization
- Public-only RSS, sitemap, metadata, and search data
- SQLite aggregate view counts with request limits and no persistent IP logs
- Baseline service security headers and origin/Host validation
- Public artifact private/draft canary scanning

## Phase 2 — authoring and publication

- Strong admin bootstrap, hashed opaque sessions, idle/absolute expiry
- Origin/Fetch-Metadata plus per-session CSRF validation on every mutation
- Vditor IR editor with mobile-first long-form, IME, offline recovery, and conflict controls
- Sanitized preview using the public rendering pipeline and revision/diff/restore support
- Versioned draft read/write with SHA-256 ETag/`If-Match`, atomic writes, 409
  conflicts, and a connected draft panel in the 文章 view is implemented on `dev`
  (after the staging checkpoint); see `docs/DRAFTS.md`
- Authenticated WebP media uploads are implemented, including listing and
  referenced-safe deletion (409 with reference locations); private media
  separation and article-scoped delivery are implemented (see Phase 3)
- Fixed-argument, serialized builds with input/output limits are implemented (`docs/PUBLISH.md`)
- Fresh public-only staging, empty release output, atomic promotion, rollback are implemented; publication only ever targets Northframe's own release directory
- Authenticated dashboard for aggregate statistics is implemented (counters only, no per-visitor data)

## Phase 3 — protected articles and legacy content

- Per-article `template` selection (Metro Technical, Editorial Serif, Swiss
  Research, Photo Journal, Project Log) is implemented on `dev`; lightbox
  galleries and 960/1600 px display derivatives are implemented. Nested
  directives, GitHub-alert syntax and EXIF extraction are still open
  (`docs/TEMPLATES.md`, `docs/DIRECTIVES.md`)
- Separate private rendered output with article-scoped opaque grants
  (implemented on `dev` as authorized runtime rendering with no-store/noindex;
  a dedicated private static build remains a later option). Password rotation
  revokes grants; private responses and media use no-store. Article-scoped
  private media delivery is implemented: separate storage plus
  `/private/<slug>/media/...` gated by a matching grant and an in-article
  reference.
- Explicit legacy directive allowlist, code highlighting, KaTeX HTML, pinned
  Mermaid SVG, tables, and sanitized raw HTML — **implemented**
- Golden fixtures and visual regression tests for every imported formula/diagram
  style — **still open**
- AST-derived heading IDs/TOC are implemented. The image pipeline now generates
  960/1600 px Photo Journal WebP derivatives; build-time content-hashed variants
  for all article images and AVIF remain open
- Read-only VanBlog snapshot importer with dry-run inventory — **implemented**
- Preserve public slugs, dates, categories, tags, aggregate views, drafts, and
  media — **partial**: views and private password remain open
- Unknown/private legacy data defaults to non-public; secrets/tokens are excluded

## Phase 4 — MCP management interface (next strategic focus)

Detailed design, permission matrix and delivery order live in `docs/MCP.md`.
MCP stays disabled by default and remains token-authenticated; it never reuses
admin sessions, cookies, CSRF or passwords.

- **M0 (implemented, public since `v0.1.0-beta.2`)**: token lifecycle
  (`mcp_tokens`, `mcp_approvals`), keyed-hash storage with deployment pepper,
  scopes, expiry/revocation, audit events, Account → MCP create-once/revoke UI,
  kill switch (`NORTHFRAME_MCP_ENABLED=false` default)
- **M1 (implemented, public since `v0.1.0-beta.2`)**: official MCP SDK
  `1.32.2` pinned, stateless Streamable HTTP JSON `POST /mcp` on MCP/admin host
  only, `public:read` tools with opaque cursors, UTF-8-safe article chunking,
  per-token/IP rate limits, bearer revocation, untrusted-content envelopes and
  redacted audit/log metadata
- **M2 (implemented, public since `v0.1.0-beta.2`)**: `drafts:read` /
  `drafts:write` through the validated draft service (If-Match conflicts,
  preview sanitization, no publish/delete/settings)
- **M3 (implemented, public since `v0.1.0-beta.2`)**: human-approved
  `publish:run` / `release:rollback` requests; console approval queue, single-use
  expiring approval, existing fixed build manager only
- **M4 (partial)**: `media:read` public metadata list implemented; comments
  moderation/stats optional later; never filesystem, backup restore,
  account/settings mutation or token management
- Gates: private/draft canary isolation, scope denial, revocation/expiry, protocol
  and size limits, rate limits, no token/body in logs, prompt-injection canaries
  with zero side effects, approval gating, and audit coverage

## Phase 4.5 — authoring console (done)

The console grows from an editor plus panels into the normal place to run the
blog. Full design and acceptance criteria live in `docs/ADMIN.md`.

- **A (done)**: persistent navigation with hash routes and a read-only article
  inventory (`GET /api/v1/admin/posts`) with search, category filter and sorting
- **B (done)**: edit published posts in place, revision snapshots, unpublish/delete
  with a trash folder, metadata panel and inline publish
- **C (done)**: media library grid, multi-upload, copy Markdown, alt/caption metadata,
  orphan cleanup
- **D (done)**: `content/site.yaml` site settings edited in the console and applied
  by a rebuild; analytics remains a disabled placeholder
- **E (done)**: self-hosted comments in SQLite plus a moderation queue and a
  guestbook page
- **F (done)**: backup/restore, release history and an audit log; see `docs/ADMIN.md`

Publishing still targets only Northframe's own release directory, and VanBlog
remains untouched.

## Phase 4.6 — reliability and polish backlog (next work packages)

Ordered after the console phases; MCP is the strategic focus, with reliability
and production-readiness gates done before enabling it.

### P0 — safety and production readiness

1. **Restore drill + backup policy** *(implemented; restore drill passed
   2026-12-20)*: scheduled backups, newest-7 retention, offsite copy guidance
   and maintenance-window messaging are implemented and covered by tests; the
   full restore drill passed on a disposable local copy (content + public/
   private media + pending SQLite snapshot + service restart), and scheduled
   backup creation/checksum verification passed in a staging deployment.
   Ongoing operational follow-ups: observe retention pruning in production,
   configure a scheduled encrypted offsite destination, and decide the offsite
   backup location; the `npm run backup:offsite` helper verifies and copies the
   latest archive and sidecar to a mounted offsite directory.
2. **Production cutover** *(executed 2026-12-20)*: cutover checklist, final
   backup, smoke checks and rollback-to-legacy-blog procedure were completed
   in an owner-approved maintenance window; the public site and admin now
   serve Northframe `v0.1.0-beta.4`, with the legacy VanBlog instance and data
   retained intact for rollback during the observation period. Offsite backup
   remains an open owner item; private operational details are kept outside
   this repository.
3. **MCP M0 → M1 → M2 → M3** per `docs/MCP.md`: completed and merged into the
   public baseline since `v0.1.0-beta.2`, including public media metadata read;
   MCP remains disabled by default (`NORTHFRAME_MCP_ENABLED=false`) pending an
   explicit production enablement decision.

### P1 — authoring and admin experience

4. **Mobile/accessibility acceptance**: real 360/390 px iOS/Android review of the
   unified article editor, drawered panels focus trap/Escape/scroll lock, tab
   arrow keys, label semantics, remaining spacing-token/dead-CSS cleanup and
   forced-colors.
5. ~~**Editor Lab maintainability**: split the `vditor-workbench.tsx` shell and
   keep a separate lab page~~ — resolved 2026-12-24: Editor Lab was removed and
   draft/new-article editing merged into the articles view; the obsolete
   workbench shell, CSS and synthetic long-document generator were deleted.
6. **Trash management**: list `content/trash`, restore trashed articles, and
   permanent cleanup with explicit confirmation.
7. **Revision diff**: show line-level differences between revisions/current
   content, timeline labels, and "copy revision as draft".
8. **Comment moderation upgrades**: queue pagination/search beyond 200 items,
   optional notification (mail/webhook), spam bulk action, and signed
   server-side submit timing if needed (pending moderation remains mandatory).
9. **Taxonomy workflow**: `content/taxonomy.yaml` display aliases and a
   separate dry-run bulk rewrite tool.
10. **Private pages**: connect private runtime pages to site settings; optional
    self-hosted privacy analytics (no third-party script, CSP stays strict).

### P2 — operational hardening

11. Audit log pagination/export and failed-login events without credentials;
    document that rate limiters are process-local and reset on restart.
12. Decide dependency-audit gate handling and wire `npm run verify:alpha` (or
    its equivalent steps) into CI/release checks; `npm audit --omit=dev`
    currently exits non-zero on the documented low-severity KaTeX advisory.
13. Real restore drill result and MCP gates recorded in private operational notes
    outside this repository.

## Phase 4.7 — lightweight collaborators and guest authors (planned)

Northframe remains a **single-owner personal blog**, not a general multi-user or
multi-tenant CMS. Collaboration is scoped to guest authors and friends whose
articles may be published on the owner's blog; it is not a second admin role.

### Boundaries

- The owner remains the only administrator and the only person who can publish,
  rollback, change site/account settings, manage backups, read audit logs, or
  access private media/drafts.
- Collaborators are content authors, not administrators. They cannot open other
  authors' drafts, moderate comments, change site settings, run shell/build
  actions, or access private/confidential stores.
- No team spaces, organization accounts, fine-grained RBAC matrix, billing or
  multi-tenant separation. Keep the model small enough to understand and audit.
- Any guest submission requires owner review before it becomes a public article;
  approved submissions still go through the normal draft/public schema and
  release pipeline. Every submission and moderation decision is audited without
  storing article bodies in audit entries.

### Phases

1. **Content model and public attribution**
   - Optional front matter `author` / `authors` fields, defaulting to the site
     author (`Polaris`) for backward compatibility.
   - Owner-managed collaborator profiles (display name, short bio, avatar,
     links, active/inactive status) stored with runtime data, not Git.
   - Public bylines, per-author archive/filter, RSS and JSON-LD `author`
     metadata; article editor lets the owner assign authors.
2. **Lightweight submission flow (off by default)**
   - Invite link or scoped contributor token/portal with expiry and immediate
     revocation, separate from admin sessions and MCP tokens.
   - Contributors can write/save only their own submission and submit it to the
     owner's review queue; no direct publish, delete, unpublish or promote.
   - Owner can edit, approve, reject or return a submission with feedback;
     approval creates/copies into the normal draft store and uses the existing
     publish/rollback workflow.
3. **Console and review experience**
   - Collaborator management panel, per-author article list and submission
     moderation queue with inline confirmations and clear audit entries.
   - VanBlog's `collaborator` page/controller in the local reference checkout can
     inform interaction details, but its broader permission model is not copied.

### Acceptance checks

- Existing articles without author metadata render/parse unchanged and default
  to the site author.
- Public pages/RSS/JSON-LD expose only intended author profiles; draft/private
  submissions never enter the public build.
- Contributor tokens are scoped, expiring, revocable and cannot reach admin APIs,
  MCP tools, other authors' work, settings, comments moderation or backups.
- Prompt/XSS/size/conflict tests pass for submission content and review actions.

## Phase 4.8 — 可选常见页面与关于页资料区

本次更新作为首个正式版前公开站的最后一步功能更新，优先补齐常见个人博客页面；全部保留为可选能力，默认不改变现有站点。

- **已实现的可选页面（`site.yaml` → `pages.*`，后台 设置 → 可选页面）**：
  - `/links` 友链：分组、头像、简介、标签、RSS；外部链接限制为 HTTPS 或站内绝对路径
  - `/projects` 项目 / 作品集：名称、描述、项目/源码链接、标签、状态、时间
  - `/now` 近况 / Now：更新日期与若干“标题 + 正文”小节
  - `/library` 书影音 / 阅读清单：书/影/音/其他、状态、评分、短评、封面与链接
  - `/resources` 资源导航：分组资源链接、简介与标签
  - `/changelog` 更新日志：日期、版本、标题、正文与标签
  - 页面在后台设置中启用后生成静态路由，并自动加入顶部导航与 Sitemap；关闭时不生成对应公开页面，也不影响手动导航配置
- **关于页资料区**：`site.yaml` → `about.*` 支持头像、显示名称、标语与 Markdown 个人介绍；`social` 链接支持平台类型（GitHub、X、哔哩哔哩、知乎、微博、YouTube、RSS、邮箱、Telegram、Discord、Mastodon、LinkedIn、抖音、小红书等），关于页以平台 logo + 文字展示，未指定时按域名/mailto/RSS 自动识别
- **后台配置**：站点设置新增“关于页面”和“可选页面”分组，社交链接增加平台下拉选择；所有配置沿用原有校验、差异预览、YAML 预览、保存/发布与审计流程
- **后续改进目标**：
  - 为可选页面条目补充构建期链接检查、批量导入导出和更细的排序操作
  - 为嵌套条目提供与头像/封面一致的媒体库选择器
  - 在保持静态构建与现有安全边界的前提下，继续评估以下候选页面（后续再做敲定）：
    - 说说 / 碎碎念 / Moments（需要新的短内容类型与后台编辑入口）
    - 相册聚合 / Photography（聚合文章中的 Photo Journal 相册）
    - 标签 / 分类索引页
    - 订阅列表 / OPML 导出页
    - 联系 / 合作 / 赞助说明页
    - 站点状态 / 站点信息页
    - 隐私说明 / 站点说明页

## Phase 5 — release acceptance gates

Originally written for alpha acceptance; these gates remain the release quality
bar. The owner-approved production cutover to `v0.1.0-beta.4` was executed on
2026-12-20 after these gates were reviewed. Remaining follow-ups (real-device
editing checks, offsite backup location) are tracked above and do not
retroactively change that decision. Shutting down or deleting the legacy
VanBlog data is never automatic and requires separate explicit approval.

- Unit, integration, artifact isolation, and browser XSS tests pass
- Build timeout/failure preserves the previous good release
- Full migrated-site link, media, RSS, sitemap, and private-content checks pass
- Backup and restore drill succeeds without production write credentials
- Desktop/mobile UI and accessibility review is accepted by the site owner
- Long-form editing passes real iOS/Android, Chinese IME, offline recovery, and conflict tests
- Multiple complete typography templates are reviewed on the same representative content
- Dependency lockfile and production configuration are reviewed
