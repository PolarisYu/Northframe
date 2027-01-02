<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/northframe-logo-dark.svg">
    <img src="docs/assets/brand/northframe-logo-light.svg" alt="Northframe" width="360">
  </picture>
</h1>

<p align="center"><strong>A sharp, content-first publishing system.</strong></p>

<p align="center">
  <a href="https://blog.polaristation.fun"><img alt="Blog" src="https://img.shields.io/badge/blog-blog.polaristation.fun-1683c5"></a>
  <img alt="Version" src="https://img.shields.io/badge/version-v0.1.3-151515">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-2ea44f">
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D24-339933">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16.5-151515">
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> ·
  <a href="https://github.com/PolarisYu/Northframe">GitHub</a> ·
  <a href="docs/RELEASE_NOTES.md">Release notes</a> ·
  <a href="docs/ADMIN.md">Admin design</a>
</p>

<p align="center">
  <img src="docs/assets/readme/hero-mockup.webp" alt="Northframe interface preview: the demo public home page on a ThinkPad-style laptop and its mobile layout on a Sony XZP-style phone" width="100%">
</p>

Northframe is the publishing system behind Polari_S_tation: a **statically generated
Next.js public site**, the **Northframe Editor writing workbench**, and a **self-hosted Fastify +
SQLite service** for authoring, media, comments, publishing, backups and operations.
Its visual language combines NextMe-inspired whitespace and typography with Metro
square corners, grids, rules and restrained motion.

> Note: all screenshots below are rendered from the repository's synthetic demo content to illustrate the UI and layouts; they contain no real articles or site data.

> **Release status: `v0.1.3`.** Production serves Northframe at
> `blog.polaristation.fun` with the admin console at
> `blog-admin.polaristation.fun`. This release includes the unified
> Northframe Editor article/draft workbench, optional TOTP/recovery-code/passkey/OIDC
> sign-in security, the statistics dashboard, the version-information page, optional
> public pages, scheduled backups and restore drills, and the optional default-off
> MCP interface; the `v0.1.3` patch improves long-article editor responsiveness
> with per-block preview memoisation, an incremental preview TOC cache, per-line
> source highlighting and incremental line measuring, while the `v0.1.2` patch
> fixes split-view preview scroll alignment and empty new-paragraph Backspace
> focus fallback in Northframe Editor, and the `v0.1.1` patch fixes mobile
> public-header auto-hide after touch navigation. The
> existing VanBlog instance and data remain intact as a rollback target during the
> observation period.

## Highlights

### 1. Content-first public site

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/home.jpg" alt="Demo site home"></td>
    <td width="50%"><img src="docs/assets/readme/archive.jpg" alt="Demo site archive"></td>
  </tr>
  <tr>
    <td align="center"><sub>Demo site home with pinned entry card</sub></td>
    <td align="center"><sub>Chronological archive cards with entry counts</sub></td>
  </tr>
</table>

- Five article layouts: Metro Technical, Editorial Serif, Swiss Research, Photo Journal, Project Log
- Photo Journal gallery with keyboard navigation, flat/polaroid layouts and geometric FLIP handoffs
- Allowlisted `:::tip / note / info / warning / danger / success / details / gallery` directives
- KaTeX MathML, lazy-loaded Mermaid SVG, syntax highlighting, search, RSS, Sitemap and theme switching
- Optional dynamic background (`dynamicBackground`): built-in Pixel Macintosh icon field with four animated simulated windows and a fixed bottom-right 44×44 pixel-Macintosh toggle (lit `^_^` CRT when on, dark screen with a short shutdown collapse when off; keycap/terminal/minimal styles and caption configurable), a scene background matching the page colour and switching automatically with light/dark themes, with a content-weighted scrim in both themes for small/thin text readability; auto-enabled only on the home page and closed with the same pixel dissolve when entering inner pages, while the manual toggle can reopen it; desktop-only for now, static frame under reduced motion, see `docs/DYNAMIC_BACKGROUND.md`
- OpenCode-style code blocks: borderless SVG language logo, language name or optional filename (```` ```ts title="src/app.ts" ````), one-click copy and automatic collapse for long snippets with details-matched 200ms expansion motion while vertical wheel scrolling passes through to the page
- Static SEO: site-wide canonicals, Open Graph/Twitter cards with a default 1200×630 share image (SVG fallback), JSON-LD (WebSite / Person / BlogPosting / BreadcrumbList), favicon and noindex on the search page
- Covers become the article title backdrop under a theme-aware translucent gradient scrim; the console provides a draggable crop preview and X/Y sliders that save a centre-relative cover offset and adapt to responsive title boxes
- About page profile with author avatar, display name, tagline, Markdown bio and social links with platform logos (auto-detection supported)
- Optional common pages (off by default; enabling one adds it to navigation and Sitemap): friend links, projects/portfolio, now, books & media, resource directory and changelog
- 960/1600 px WebP derivatives for list cards and galleries; originals remain in the lightbox

### 2. Articles & drafts workbench

The admin **文章** view now owns the full content flow: **已发布 / 草稿 / 全部** tabs (the all tab mixes drafts with published articles and marks drafts with a 「草稿」 badge), and **新建文章** creates a server draft and opens the unified editor. Published articles and drafts share the same Northframe Editor shell; the former standalone Editor Lab experiment page was removed.

<p align="center">
  <img src="docs/assets/readme/admin-editor.jpg" alt="Unified article and draft editor (demo article, split view)" width="100%">
</p>

- Northframe Editor ([`@northframe/editor` standalone repository](https://github.com/PolarisYu/Northframe-Editor), linked as the `packages/editor` git submodule): block-aware lossless Markdown with click-to-edit instant blocks, live public rendering, source + anchored template-preview split with synchronized scrolling aligned at content-relative block tops, empty new-paragraph Backspace returning focus to the preceding block, custom `:::` directives and gallery italic captions
- Shared `@northframe/article-view` template shells and `nf-prose-preview` pipeline for both public pages and admin previews
- Single-column instant editing with an explicit `编辑 / 公开预览` tab on mobile; automatic source + preview split on wide screens; shell fullscreen keeps both panes
- Source saving preserves hard breaks, task lists, EOL style and untouched blocks; front matter stays outside the editor body
- Markdown source views (source and split) include lossless syntax highlighting for headings, emphasis/strong/strike, inline and fenced code, links/URLs, quotes, lists/task lists, horizontal rules and `:::` directives; the overlay shares textarea metrics and scroll position without changing any source bytes
- IndexedDB local recovery keyed per document (`post:<slug>` / `draft:<slug>`), SHA-256 draft ETags with `If-Match` conflict reload, and published-article revision snapshots
- Drafts can be saved with incomplete metadata; promote to public (two-step confirm with conflict handling), promote to private (reader password) and delete draft all live in the editor
- Drag/drop, Ctrl+V paste and picker upload through the authenticated WebP pipeline; a 图片上传：公开/私密 toggle switches inline uploads between `/media/...` and private `/private-media/...` (cover upload remains public)
- Shared Windows 8-inspired top-right slide-in console flyouts: save (`Ctrl+S` included), image/cover upload, publish, media, comments, settings, backups, account security key operations, login success, logout/auto-logout and logout errors report success/error with a close button, auto-dismiss, hover/focus pause and optional action buttons; public builds bundle no audio, and hosts can supply their own notification sounds through `window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds` or the `ToastProvider` prop, including named `events` overrides such as dedicated `login` / `logout` sounds (see `docs/ADMIN.md` and `apps/admin/public/admin-config.example.js`)
- Public demo consoles can enable server-side demo mode (`NORTHFRAME_DEMO_MODE=true`): browsing stays available and only `demo-` prefixed drafts can be written (up to 10), while published content, settings, media uploads, backups, account security, comment moderation and publish/rollback are denied; shared demo credentials and limitations can be clearly disclosed and prefilled on the admin login screen through `window.__NORTHFRAME_ADMIN_CONFIG__.demo` (see `docs/ADMIN.md`)

### 3. Complete admin console

<p align="center">
  <img src="docs/assets/readme/admin-overview.jpg" alt="Admin overview (demo site)" width="100%">
</p>

<p align="center">
  <img src="docs/assets/readme/admin-stats.jpg" alt="Statistics dashboard (demo site)" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/admin-posts.jpg" alt="Article and draft inventory (demo site)"></td>
    <td width="50%"><img src="docs/assets/readme/admin-account.jpg" alt="Account security, MFA and passkeys (demo site)"></td>
  </tr>
  <tr>
    <td align="center"><sub>Published / drafts / all views and article actions</sub></td>
    <td align="center"><sub>TOTP QR, recovery codes, passkeys, OIDC, sessions and idle timeout</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/admin-media.jpg" alt="Media library"></td>
    <td width="50%"><img src="docs/assets/readme/admin-settings.jpg" alt="Site settings"></td>
  </tr>
  <tr>
    <td align="center"><sub>Public/private media, derivatives, references and orphan scan</sub></td>
    <td align="center"><sub>Build-time site settings and change preview</sub></td>
  </tr>
</table>

- **Overview**: public/unlisted/draft counts, media storage, views, comments, release state and recent updates
- **Articles**: in-place editing, revision snapshots/restore, duplicate to draft, unpublish and trash
- **Statistics**: summary metric cards, top-article ranking bars, site content composition rings (article status plus top-5/other tag share), category distribution, comment moderation ring and the full article table; aggregate counters only, with no IP, User-Agent or per-visitor records
- **Media**: public/private stores, paged thumbnails, multi-upload, copy URL/Markdown/HTML, alt/caption metadata, references and orphan cleanup
- **Comments**: pending/approved/rejected queue, bulk actions, replies and blocklist
- **Settings**: identity, navigation, footer, SEO, social links (with platform logo selection), about page (avatar/name/tagline/bio), optional pages (friend links/projects/now/books & media/resources/changelog), light/dark accents, dynamic background (enable switch, preset, palette, default-on, toggle style and caption), diff preview and save-and-publish
- **Account**: Windows-8-style user tile, username/password changes, TOTP MFA with scannable QR-code enrollment and one-time recovery codes, WebAuthn passkeys (passwordless / second factor), optional OIDC SSO, idle timeout setting, active session list and revocation
- **Publish**: build log, release history and direct rollback
- **Backups**: streamed tar.gz of content, media and a SQLite `VACUUM INTO` snapshot with SHA-256 verification
- **Audit**: actor/action/target/timestamp without storing request bodies
- **Version info**: Northframe and standalone Northframe Editor versions, workspace package versions, direct open-source dependencies and design-reference projects (version, license, role, decorative local inline-SVG logos), current release and attribution notes

### 4. Self-hosted comments and guestbook

Article pages and `/guestbook/` share one SQLite comment store:

- Public submissions default to **pending**
- Replies, blocklist, honeypot, minimum submit time, per-page/global IP limits, bounded pending queue and rate-limited comment reads
- No IP addresses stored; only a salted HMAC for rate limiting
- Plain-text bodies and `https://`-only website links

### 5. Publishing, backups and operations

- Fixed-argument serialized Next.js builds with one shared build/rollback lock, rate limits, failure isolation and atomic promotion
- Private/draft canary and design-preview scans before promotion
- Backups verify SHA-256 and tar structure, create a safety backup, roll back failed restores, reject unsafe archive paths and stage the DB snapshot for next-start application; writes are blocked until restart
- One Fastify service isolates public and admin hostnames with Caddy/systemd templates

<p align="center">
  <img src="docs/assets/readme/admin-backups.jpg" alt="Backups" width="100%">
</p>

### 6. Safety and boundaries

- scrypt admin hashes, session + CSRF, optional TOTP MFA with scannable QR enrollment and recovery codes, WebAuthn passkeys, OIDC SSO, configurable idle expiry, admin-host-only management APIs, admin origin strictly same-origin and public writes strictly public-origin
- Host/route-scoped Origin/Fetch-Metadata/rate limits with pinned global buckets/CSP/`nosniff`/frame denial
- Isolated public, draft and private content roots; article-scoped private grants and rendered-resource-only private media access
- Real content, media, `.env`, sessions and SQLite stay out of Git

## Five article templates

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/template-metro.jpg" alt="Metro Technical layout example"></td>
    <td width="50%"><img src="docs/assets/readme/template-editorial.jpg" alt="Editorial Serif layout example"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Metro Technical</strong> · long-form technical article, TOC rail, code and figures</sub></td>
    <td align="center"><sub><strong>Editorial Serif</strong> · centred serif column and slow reading rhythm</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/template-swiss.jpg" alt="Swiss Research layout example"></td>
    <td width="50%"><img src="docs/assets/readme/template-photo.jpg" alt="Photo Journal layout example"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Swiss Research</strong> · numbered sections, research tables, math and collapsible TOC</sub></td>
    <td align="center"><sub><strong>Photo Journal</strong> · large title header, polaroid stack and gallery</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/assets/readme/template-log.jpg" alt="Project Log layout example" width="72%">
      <br><sub><strong>Project Log</strong> · progress nodes, checklists and engineering logs</sub>
    </td>
  </tr>
</table>

## Feature gallery

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/feature-gallery.jpg" alt="Photo Journal gallery (flat mode)"></td>
    <td width="50%"><img src="docs/assets/readme/feature-structured.jpg" alt="Tables, code and math"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Photo gallery</strong> · flip/flat modes, polaroid stack and lightbox</sub></td>
    <td align="center"><sub><strong>Research typography</strong> · wide tables, code, math and multilingual paragraphs</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/feature-guestbook.jpg" alt="Guestbook (demo comments)"></td>
    <td width="50%"><img src="docs/assets/readme/feature-comments-admin.jpg" alt="Comment moderation"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Guestbook</strong> · plain-text comments, replies and post-moderation display</sub></td>
    <td align="center"><sub><strong>Moderation</strong> · pending/approved/rejected tabs, bulk actions and blocklist</sub></td>
  </tr>
</table>

## Quick start

Requires Node.js 24+ and npm 11+. Initialize the editor submodule after cloning:

```sh
git submodule update --init --recursive
npm install
npm run dev
```

- Public site: <http://localhost:3000>
- Admin console: <http://127.0.0.1:5173>
- Health check: <http://localhost:4100/api/v1/health>

Generate an admin password hash with:

```sh
npm run hash-password --workspace @northframe/service
```

Write `NORTHFRAME_ADMIN_USERNAME` and `NORTHFRAME_ADMIN_PASSWORD_HASH` into `.env`,
then restart the service.

## Verification

```sh
npm run typecheck
npm test
npm run test:production-build
```

Current coverage (2027-01-01, `dev`): service **145**, admin **51**, web **99**,
content **17**, editor **26**, root scripts **3** (341 total), including about page/social logos,
optional pages, checksum-verified offsite backup sync, dynamic background, header auto-hide after touch navigation, code-block/TOC regressions, scheduled backups/retention, gzip-compressed large article saves with a decompressed size limit, editor auto/manual layout with public-template previews, scroll-sync round-trips, empty new-paragraph focus fallback and admin toast flyouts with custom notification-sound config.

## Documentation

- [`docs/ADMIN.md`](docs/ADMIN.md) — console phases A–F, decisions and acceptance
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) — stack, architecture and commands
- [`docs/IR_EDITOR.md`](docs/IR_EDITOR.md) / [`docs/NORTHFRAME_EDITOR.md`](docs/NORTHFRAME_EDITOR.md) and [`packages/editor/README.md`](packages/editor/README.md) — editor behavior, architecture and adapter guide; standalone editor repository: <https://github.com/PolarisYu/Northframe-Editor> (linked as a git submodule)
- [`docs/MEDIA.md`](docs/MEDIA.md) — uploads, WebP, derivatives and media library
- [`docs/DRAFTS.md`](docs/DRAFTS.md) / [`docs/PUBLISH.md`](docs/PUBLISH.md)
- [`docs/TEMPLATES.md`](docs/TEMPLATES.md) / [`docs/DIRECTIVES.md`](docs/DIRECTIVES.md)
- [`docs/PRIVATE.md`](docs/PRIVATE.md) / [`docs/AUTHENTICATION.md`](docs/AUTHENTICATION.md)
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- [`docs/MCP.md`](docs/MCP.md) — MCP strict scopes, approval model and Streamable HTTP endpoint (disabled by default)
- [`SECURITY.md`](SECURITY.md) / [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md)

## Known boundaries

- The legacy blog data is retained as a rollback target during the observation period; decommissioning it needs separate approval
- MCP provides independent Bearer tokens, public read-only tools, draft read/write, human-approved publish/rollback and public media metadata; disabled by default, comment moderation/stats remain optional
- The full restore replacement flow passed a disposable local copy drill (2026-12-20); scheduled backups and retention are implemented
- Real 360 px device review and unified article-editor motion/IME observations continue
- Private runtime pages are not yet connected to site settings

## License

[MIT](LICENSE) © 2026 Northframe contributors.

MIT was chosen for low-friction self-hosting, learning and reuse while keeping
copyright and warranty notices. If you later want to prevent closed-source hosted
forks, AGPL-3.0 is the alternative to consider.

## References

- [NextMe](https://github.com/hamster1963/NextMe)
- Northframe Editor's interaction model was informed by Vditor's IR/SV modes; it now uses an independent block-aware core and the Vditor dependency was removed
- [Next.js](https://nextjs.org/) · [Fastify](https://fastify.dev/) · [sharp](https://sharp.pixelplumbing.com/)
- Original site reference: <https://buycoffee.top/>

See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for third-party notices.
