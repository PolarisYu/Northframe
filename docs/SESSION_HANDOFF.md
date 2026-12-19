# Northframe session handoff

Canonical resume point. Do not rely on old chat history; use this file, `AGENTS.md`,
`docs/DEVELOPMENT.md`, `docs/IR_EDITOR.md`, `docs/DRAFTS.md`, `docs/MEDIA.md`,
`docs/DEPLOYMENT.md`, `docs/PUBLISH.md` and `docs/DESIGN_SYSTEM.md`.

## Current status — 2026-12-19 (authoritative)

The sections below this block are a chronological work log; some early entries
describe intermediate states that are no longer current. Current facts:

- Public baseline is `dev`; `v0.1.0-beta.3` (2026-12-19) is the third public
  beta, with `main`, `feature/mcp`, tag and GitHub Release synced for the
  release. MCP was merged into `dev` and `main` for `v0.1.0-beta.2`
  (2026-12-16) and `feature/mcp` is kept as a synced internal branch. MCP
  remains default-off (`NORTHFRAME_MCP_ENABLED=false`), uses independent Bearer
  tokens, strict scopes and human approval for publish/rollback; it never
  reuses admin sessions.
- Core blog is complete on the test station: static public site, admin console,
  drafts, in-place article editing with revisions, media/private media,
  comments, site settings, backups/restore, aggregate stats and atomic publish
  rollback. Markdown files remain the source of truth.
- Latest hardening (2026-12-16): fixed editor private-upload stale ref and
  published-article `<br>`/preview sanitisation, removed unauthenticated global
  login lock bucket in favour of per-IP/subnet/account limits, unified
  draft/article mutation locks, protected promote-over-published with digest +
  revision snapshot, added site.yaml to media reference scans, listed large
  underived media, refreshed public views/stats after publication, restored
  static 404 for HTML, attachment headers for non-raster media, dynamic
  drafts/private canary scanning, process-group build kill, synthetic demo
  assets, CI workflow and docs reconciliation. MCP follow-ups on `feature/mcp`:
  publish approvals settle to executed/failed only after the async build
  finishes, token revocation cancels pending approvals and claim re-checks token
  state, and overview `capabilities.mcp` reflects the enabled switch.
  Editor cleanup (2026-12-16): on owner approval, Cherry Markdown/CodeMirror
  prototypes, dead Editor Lab files, CSS and npm dependencies were removed;
  Vditor 4.0.1 is now the sole editor core and the workbench shell lives in
  `apps/admin/src/editor/workbench.css`. `v0.1.0-beta.2` bumps all workspace
  versions/health/MCP server info; tests were root 2, admin 56, service 129, web
  72, content 13 (272 total) plus production build before the code-block work.
  Code block experience (updated 2026-12-17): shared
  `packages/ui/src/code-block.tsx` and `code-meta.ts` add OpenCode-style headers
  with borderless 16px SVG language logos (`packages/ui/src/language-icons.ts`,
  38 MIT-licensed OpenCode file-type icons with attribution in
  `THIRD_PARTY_NOTICES.md` and a monochrome fallback) plus language name or
  optional filename (`title="..."`, `filename=...`, bare path, `lang:path`),
  clipboard copy with fallback, and client-only auto-collapse for tall blocks
  using the same details-disclosure motion (200ms `max-height` easing, 160ms
  gradient fade, 180° chevron rotation). Wheel pass-through fix (2026-12-17):
  removed `overscroll-behavior: contain` from `.nf-code-body` so vertical wheel
  events over code blocks continue scrolling the page or editor preview pane.
  No-JS/static output keeps complete code
  and hides dead controls until hydration; `apps/web/test/code-block.test.tsx`
  covers parsing, sanitization, icon definitions, static output, thresholds and
  wheel pass-through CSS. Mobile cover/TOC fix (2026-12-18): the mobile
  `.article-toc-mobile` disclosure now renders outside the cover-backed
  `<header>` for Metro Technical, Swiss Research and Project Log, so expanding
  the TOC no longer stretches or re-crops the cover backdrop; desktop sidebar
  TOC is unchanged. Spacing follow-up (2026-12-18): the mobile TOC disclosure
  reserves a 32px bottom margin before the article body so the first body
  element no longer touches the TOC links. Test counts are now root 2, admin 56,
  service 129, web 83, content 13 (283 total). Test station release
  `7ef03e5ac2f7` passed the baseline 20/20 browser checks, `2dbe4f27777d`
  passed 14/14 refinement checks, `64a776bdb38c` passed 4/4 wheel checks,
  `1992e7b4d843` passed 4/4 mobile cover/TOC checks (390px header 524→524px,
  TOC 31→308px, desktop sidebar retained), and `79dd44356819` (736 files)
  passed 2/2 spacing checks (closed/open gap 32px before first H2); the only
  console error was the pre-existing admin `/favicon.ico` 404. Admin layout now follows the
  full-width VanBlog-style app shell: left sticky sidebar at the viewport edge,
  full-width header, 1360px adaptive views and a compact centred login card.
  Editor previews use the shared public `@northframe/ui` Markdown renderer
  (including directive callouts/galleries) with source↔preview scroll sync,
  unified toolbar dimensions/hover states, shell-level fullscreen and
  outside-click/Escape closing for publish/more menus.
- Dynamic background (2026-12-19, `dev`): `site.yaml` gained the optional
  `dynamicBackground` interface (`enabled`, built-in `pixel-macintosh` preset,
  `palette`, `defaultOn`, fixed-position toggle `variant`/`label`) with legacy
  files defaulting cleanly, admin **设置 → 动态背景** controls and diff labels.
  Default toggle variant `macintosh` is a 44×44 pixel-art compact Macintosh
  (same footprint/gap-aligned above the back-to-top button): the lit CRT shows
  `^_^` with a green LED, power-off collapses the CRT to a dark screen, and
  power-on replays a short warm-up; `keycap`/`terminal`/`minimal` remain as
  optional captioned styles. The public site lazy-loads the Pixel Macintosh
  engine only on wide desktops (`>=1024px`); the scene paints the current
  `--page` colour in both light and dark themes and switches automatically with
  theme/system changes, while the toggle remembers the visitor's choice in
  `localStorage` (`nf-dynamic-bg`). Both themes use a content-weighted radial
  page-colour scrim (stronger over the reading area, livelier margins; dark
  theme gentler) so thin and small type stays legible. Automatic display is
  home-page only: navigating from home into an article (or between non-home
  pages) closes the background with the same left-to-right pixel dissolve via
  `pixelFadeOut()`, while returning home restores the remembered preference and
  a manual toggle click can reopen it on inner pages. Narrow/mobile
  backgrounds remain disabled pending later verification; reduced-motion
  renders a static frame. Details: `docs/DYNAMIC_BACKGROUND.md`.
- Homepage accent & routing polish (2026-12-19): decorative diagonal corner
  hatches on metric cells, slanted accent caps on the hero grid / home section
  rules / footer, diagonal arrow nudges for links and post cards, and a
  diagonal sheen on primary-button hover/focus (disabled under reduced
  motion); body text and layout stay orthographic. The root layout now emits
  `<html data-scroll-behavior="smooth">` so Next.js disables CSS smooth scroll
  while resetting scroll on route changes; previously navigating from the top
  of home to an article could animate to the bottom. Regression test:
  `apps/web/test/scroll-state.test.tsx`.
- **v0.1.0-beta.3 release (2026-12-19)**: all workspace/package-lock versions,
  `/api/v1/health` and MCP `SERVER_INFO` are `0.1.0-beta.3`; README badges/status,
  `docs/BETA_RELEASE.md` and tests were updated. Local gates passed:
  `npm run typecheck`, `npm test` **295/295** (root 2, admin 57, service 129,
  web 92, content 15) and `npm run test:production-build`. Test station source
  was rebuilt and public site republished via the admin publish API to release
  `7fbf43057b34` (739 files, previous `a72b3f918121`); `/api/v1/health` returns
  `0.1.0-beta.3`; public home/admin return 200; VanBlog remains HTTP 200 and
  untouched.
- VanBlog remains the only production blog; final DNS/Caddy cutover requires a
  separate owner-approved rehearsal and window.

## Branch and repository

- Local repo: `D:\Code\OpenSource\Northframe`
- Branch: `dev`, tracking `origin/dev`. `main`, `feature/mcp` and tag
  `v0.1.0-beta.3` are fast-forwarded with `dev` for the third public beta
  (2026-12-19); GitHub Release `Northframe v0.1.0-beta.3` is published as a
  prerelease. The earlier `v0.1.0-beta.2` tag remains on `23d9a46`,
  `v0.1.0-beta.1` on `b98bca7` and `v0.1.0-alpha.3` on its original release
  commit; older beta.1/beta.2 GitHub drafts remain unpublished.
- Latest code commit: run `git log -1 --oneline`.
- Next work starts from `dev`, not `main`; staging deploys and verification
  commits remain on `dev` until the next owner-approved release.
- Remotes: `origin` = `https://git.polaristation.fun/Polaris_Yu/Northframe.git`
  (internal), `github` = `https://github.com/PolarisYu/Northframe.git` (public).
  Use `git push origin <ref>` for internal and an explicit approved
  `ALLOW_GITHUB_PUSH=1 git push github <ref>` for public pushes. The local
  `.git/hooks/pre-push` blocks GitHub pushes without that env flag. HTTPS push to
  the internal remote may fail authentication once; retry immediately.
- Working tree was clean at this snapshot.

## At a glance

- Public frontend: Next.js 16.5 static export
- Admin: Vite + React authenticated console
- Service: Fastify 5, SQLite, WebP media upload, versioned draft read/write
- Editor: Vditor 4.0.1
  - Mobile/narrow: single-column Instant Rendering (IR)
  - Desktop split: raw Markdown source (SV) + rendered preview
- Versioned drafts are implemented: `content/drafts/`, atomic writes,
  SHA-256 ETag/`If-Match`, 409 conflicts, admin-only no-store APIs, and the
  workbench documents panel is connected end-to-end (`docs/DRAFTS.md`).
- The publication pipeline is implemented: draft → public promotion with the
  strict schema, serialized fixed-argument Next.js builds, canary/design scans,
  atomic promote and rollback (`docs/PUBLISH.md`).
- Password-protected private articles are implemented: article-scoped opaque
  grants, scrypt hashes, rotation-revocation, rate-limited unlock forms and
  shared-pipeline rendering with no-store/noindex (`docs/PRIVATE.md`).
- Private media is now article-scoped: `/private-image` uploads, scoped
  delivery at `/private/<slug>/media/...` requiring a matching grant **and** an
  in-article reference; public media remains public by URL.
- The console now includes aggregate reading statistics (no per-visitor data).
- Per-article layout templates are implemented: `template:` in front matter
  selects one of five layouts (default `metro-technical`), wired through the
  publish schema, the web renderer and the workbench selector
  (`docs/TEMPLATES.md`).
- The post-alpha.2 UI iteration is merged into `main` and remains under active
  work on `dev`: chapter TOCs in the article rails, polaroid pile with mirrored
  pull animations and lightbox, and timeline nodes for Project Log. The review
  fixes share AST-derived heading IDs, isolate multiple gallery instances,
  preserve keyboard focus/deep links, and include wrapped captions in pile
  measurement. The Photo Journal demo originally used external illustrations and
  travel photographs; as of 2026-12-16 it uses only small local synthetic SVG
  placeholders (same 9 + 12 counts) with masonry/grid and pile layouts.
- Post-merge motion polish adds a root-only theme crossfade, animated native
  disclosures, staggered lazy-photo fade-in, and theme-control icon/label
  transitions. Reduced-motion and no-JavaScript paths remain functional.
  Search uses focus-within plus quiet count/empty fades; the timestamp tool
  fades its result block and transitions error borders. Photo reveal is 650ms
  opacity + 760ms movement, with a 16px offset.
- Next optimization phase starts from `dev`; no new release tag exists yet.
- Structured writing is implemented: allowlisted `:::tip/note/info/warning/
  danger/success/details/gallery` blocks rendered by the shared sanitized
  pipeline, with a workbench 结构化预览 panel (`docs/DIRECTIVES.md`). Staging
  verified callouts + gallery with a real uploaded `/media` image through a
  publish build (12 checks); smoke content was removed afterwards.
- Five layout demo articles ship with the demo content (one per template) and
  demonstrate all directives; staging served all five with correct layouts
  (20 checks, including the gallery image as `image/webp`). Photo Journal now
  groups 9 Pixiv illustrations and 12 travel photographs, all resized to WebP
  with original ratios and content-specific captions.
- Backup/restore drill passed 7/7 (SQLite integrity ok; draft, media file,
  private grant/page, view counters and the served release root all restored
  into an isolated instance). Browser XSS regression passed for the public
  article, private article and admin structured preview; results are recorded in
  `docs/ALPHA_RELEASE.md`.
- Staging runs this build; both the private article reader flow and the
  private-media flow passed over real HTTPS (2026-12-06) and smoke content was
  cleaned up.
- Staging was switched to the migrated VanBlog content root on 2026-12-08:
  `/srv/northframe/content/public`, 16 public posts, 208 media
  files under `storage/media/vanblog`. A real publish build passed 11/11 checks
  (home, photo galleries, Project Log nodes, KaTeX math, Mermaid, private/unpublished
  isolation, all media 200). The previous env is backed up as
  `.env.production.pre-vanblog-migration-20261208`. VanBlog itself was untouched.
- VanBlog migration polish (2026-12-08): article TOCs are sticky, highlight the
  current chapter while scrolling, and auto-scroll the active entry into view.
  Only the desktop side rails are scroll containers; the narrow-screen
  collapsible TOC uses normal overflow so wheel events reach the page.
  Body images are emitted with intrinsic `width`/`height`, so lazy loading no
  longer shifts headings or the scroll-spy. The migration flag
  `--italic-captions` is opt-in and converts "image followed by an italic line"
  into `<figure>/<figcaption>`; it is off by default because that is an
  author-specific convention, not general Markdown semantics. Photo Journal has
  no chapter TOC by design. Commit `f08ad80` is deployed to staging and the
  service restarted; the public content was resynced and release `856b864babfc`
  was promoted through the admin publish API (634 files). Gallery variant deployment
  used service → backfill → web order, with 386 generated files and no failures.
- Content formatting pass (2026-12-13): all 16 migrated posts got canonical front
  matter order, a rewritten 62–113 character teaser `summary` (the "more"-before
  text; Northframe has no `<!--more-->` split), a `cover` pointing at a real local
  image (15/16; only `13.md` has no suitable image), and every legacy
  `<!--more-->` / `<!-- more -->` marker removed. Bodies were verified against a
  pre-edit backup to be byte-identical apart from marker removal. Backups:
  `I:\Backup\Northframe\posts-2026-12-13` locally, and
  `content/posts-backup-20261213.tar.gz` on staging.
- Follow-up (2026-12-13): `13.md` now sets the Caddy wordmark as its cover and the
  card renders logo/SVG covers with `object-fit: contain` (16/16 posts have a
  cover); the commented-out image line in `5x7-dot-matrix.md` was removed. Live
  release `6b8bc1ca1363`.
- Authoring console phase A (2026-12-14): the console now has a persistent left
  navigation with hash routes (文章 / 概览 / Editor Lab / 发布 / 统计) and a
  read-only article inventory. `GET /api/v1/admin/posts` (admin-only, no-store)
  reads the public content root per request and returns title, summary, category,
  tags, template, visibility, cover, views and timestamps; the UI adds search,
  category filtering, sorting and a link to each live page. Phases B–F (in-place
  article editing with revision snapshots, media library, `content/site.yaml`
  settings, self-hosted comments/guestbook, backup and audit log) are designed in
  `docs/ADMIN.md`. Decisions: edit published posts in place, self-host comments in
  SQLite, use taxonomy aliases by default plus a dry-run rewrite tool for true
  renames. Service tests are now 55; admin navigation was verified in the local
  Vite build with no console errors.
- Phase A deployment (2026-12-14): the admin bundle and service were rebuilt on
  staging and the service restarted; `https://alpha-admin.polaristation.fun`
  serves the new shell, `/api/v1/admin/posts` answers 401 without a session and
  404 on the public host, and the logged-in console lists 18 posts. A pre-existing
  CSP console error from a Vite-inlined KaTeX font was fixed by setting
  `assetsInlineLimit: 0` for the admin build; the console is now clean. Commits
  `159407b` (phase A) and `531127a` (font assets).
- Phase B (2026-12-14): published posts can be edited in place. New
  `apps/service/src/articles.ts` + routes `GET/PUT/DELETE /api/v1/admin/posts/:slug`
  and `POST …/unpublish`: If-Match required, schema validation before writing,
  revision snapshot to `content/revisions/<slug>/` (20 kept), atomic replace,
  unpublish to drafts (create-only) and delete to `content/trash/`. The console
  gained an article editor (canonical front-matter form + Markdown body with the
  shared preview, dirty tracking, Ctrl/Cmd+S, conflict banner, inline
  unpublish/delete) and a front-matter round-trip module with tests. Verified end
  to end on a temporary content copy: no false dirty state, save + revision,
  409 + reload, unpublish to draft, delete to trash. Tests: admin 44, service 65,
  web 52; typecheck clean. Known limitation: the body pane is a textarea, Vditor
  reuse is the next step.
- Phase B deployment (2026-12-14): admin bundle and service rebuilt on staging and
  the service restarted. Verified over HTTPS: anonymous `GET /api/v1/admin/posts/13`
  returns 401, the public host returns 404, an authenticated session receives the
  article body, and the editor page for `/post/13/` loads with 已同步 state and no
  console errors. No staging article was written during verification.
- Phase B2 (2026-12-14): the body pane is now a Vditor IR editor using the existing
  self-hosted assets; revisions have an API (`GET …/revisions`, `GET
  …/revisions/:name`, `POST …/restore`) and a console panel with view/restore; the
  list gained "复制为新草稿"; the cover field keeps manual input and adds a media
  picker plus drag-and-drop upload, backed by a new read-only
  `GET /api/v1/admin/media/library` that also lists migrated media (592 files on
  the preview root). Verified locally against a temporary content copy: Vditor
  loads and saves, a revision appears after saving, view/restore works and
  snapshots the pre-restore version, the picker fills the cover, dropping a PNG
  uploads and fills it, and duplicate creates `blog-copy` style drafts. Tests:
  admin 44, service 71, web 52; typecheck clean.
- Phase B2 deployment (2026-12-14): admin and service rebuilt on staging and the
  service restarted. `media/library` and `revisions` return 401 anonymously and
  404 on the public host; the editor at `/#/posts/13` loads Vditor with 21 toolbar
  buttons, the revision panel and 已同步 state without console errors. A Vditor
  content-theme mismatch (`classic` vs `light.css`) was fixed in `068925b`.
- Preview fixes after screenshot review (2026-12-14): `preview.maxWidth: 0` gave the
  Vditor body zero content width (text wrapped one character per line); set to 760
  in `a9ebecc`. The media picker mounted all 592 migrated photos, which stalled
  layout and even prevented a screenshot; it now renders 60 at a time (`8537e1f`)
  and the library returns a 960 derivative as the thumbnail, skipping underived
  raster files above 512 KB (`6f9eaec`). Staging now shows the picker with 60
  thumbnails in under two seconds. The live page now
  contains the sized images, 12 figure captions, the `ResizeObserver` TOC code,
  the updated CSS and KaTeX HTML math. Public/admin return 200 and VanBlog
  stays 200.
- Phase C media library (2026-12-14, `66dba36`): a standalone **媒体** view with
  public/private stores, a 60-per-batch thumbnail grid, multi-file drag-and-drop,
  search/sort, per-item and total storage, copy URL/Markdown/HTML, dimensions,
  alt/caption saved to `storage/media-library.json`, reference locations, an
  orphan scan and confirmed cleanup. Gallery derivatives are no longer listed as
  separate items, so the public library reports 201 originals (not 587 files).
  Staging verified: 201 items / 210.5 MB, one orphan found by the scan; uploaded
  and deleted single and multi-file batches; metadata saved; a private item showed
  `3509 × 2481` and its private reference; paste-to-upload inserted an image into
  the article editor without saving the article. Service 75 tests, admin 49,
  typecheck clean. `f63ec36` stores metadata under the canonical resolved URL.
- Phase D site settings (2026-12-14, `f90f1ab`): `content/site.yaml` now uses
  the shared `@northframe/content/site` Zod schema, a 64 KiB bound, atomic ETag
  writes, CSRF and conflict protection. The admin **设置** view edits identity,
  navigation, footer/credit/copyright/ICP, SEO, social links and light/dark
  accent colours, with media pickers, a field-level diff and save-and-publish.
  The static build bakes settings into layout, metadata, RSS and article OG/Twitter
  tags; defaults exactly preserve the old site. Tests: service 82, admin 52,
  web 58, content 12, root scripts 2; typecheck and production/artifact builds
  pass. A sentinel build verified settings in HTML/RSS/OG and no `site.yaml`
  leak. Staging save/reload/restore passed, release `554e8fe999ee` promoted
  with 634 files; the home page, RSS, light/dark accents and article OG were
  verified without console errors. Analytics remains a disabled ID-only
  placeholder and private runtime pages are intentionally not connected yet.
- The private SFX article was rebuilt from its full local VanBlog Markdown
  backup (the public API only exposed metadata), with five images moved into the
  article-scoped private media store and a new owner-provided password. It is
  deployed to staging at `/private/polaris-sfx-power/`: anonymous 401, unlock
  303, authorized 200, scoped media 200 `image/webp`, and the same media without
  a grant 401. Only the scrypt hash is stored in the ignored private content;
  the plaintext password is not in Git or in any file.
- Historical VanBlog view counts are **not** migrated: the public API snapshot
  has no view-count field. Counts will not be fabricated; if the owner later
  supplies an export or database dump, they can be imported into the service
  database.
- Metro Technical, Swiss Research and Project Log now share the Photo Journal
  header block (back link, template eyebrow, large light title, summary,
  compact meta); Editorial Serif keeps its own serif header.
- Swiss Research now uses the same sticky left TOC rail as Metro/Log on wide
  screens; the header collapsible TOC remains only below 960px. All three rails
  are 200px wide with a 32px gap, share the same TOC list styling, and no longer
  carry a heavy top rule.
- Project Log nodes are now native `<details>` disclosures: collapsed by
  default, 13px rail markers, `+`/`−` affordance, an animated 220ms
  `::details-content` expansion, and TOC entries that auto-open the containing
  node before scrolling. TOC jumps open the node without the height animation
  and scroll instantly, so h3 targets land exactly; the scroll-spy treats
  headings in closed disclosure bodies as hidden while keeping summary headings
  visible. The scroll-spy skips headings inside closed
  nodes so the active TOC entry stays visible. Client-side DOM regrouping keeps
  the server HTML complete for no-JS readers.
- Two temporary unlisted review fixtures live in `content/public/posts` and on
  staging: `review-editorial-serif.md` and `review-swiss-research.md`. They cover
  the two templates unused by the migrated posts and mix zh/en/ja text with every
  prose level, tables, code, math, Mermaid, directives, galleries and long TOC
  sections. Long-line samples use `js` fences, and the bash appendix wraps the
  npm line in a loop because highlight.js emits no tokens for the bare npm line.
  Remove the fixtures after the owner's manual review.
- Tables render through a shared `.table-scroll` wrapper: on narrow screens the
  table scrolls horizontally inside its own box instead of widening the page.
  The private shell carries the same inline rule.
- Prose headings now have a marked hierarchy: h2 uses a section rule with an
  accent segment, h3 an accent bar, h4 a diamond, h5 a triangle, h6 a mono
  label, and `hr` an ornamental divider. The Project Log keeps its mono timeline
  h2 without the extra rule. Body text stays 17px while h4/h3/h2 are 20/24/26px.
- All article images now share one zoom lightbox (`apps/web/components/
  image-lightbox.tsx`): blurred backdrop, contained photo with no frame,
  animated wheel zoom, drag-to-pan while zoomed, translucent top-right close
  button, Escape close. Photo Journal no
  longer has previous/next controls inside the lightbox; its grid/pile
  navigation stays outside it.
- The site header now hides while scrolling down and returns on scroll up
  (sticky on every width, with a direction accumulator and hysteresis); a fixed
  square back-to-top button with the disclosure chevron fades in after 480px
  and respects reduced motion.
- Photo Journal performance pass 1: stack mode mounts only the visible pile
  plus a two-card preload window (six images max) instead of every image, and
  View Transitions are limited to galleries of two images or fewer. The 19-card
  gallery now mounts 6 images in stack mode and switches modes in ~15ms of
  synchronous work; captions only tokenize for the top card.
- Photo Journal handoff fix: direct border-box geometry replaces non-uniform
  whole-card scaling, while figure/image/caption metrics morph independently and
  pile rotation is preserved. The real card stays visible under the fading clone
  with CSS transitions frozen until cleanup; scroll/resize cancels stale fixed
  clones immediately. Browser checks on all four moving cards measured 0–0.01px
  endpoint error in both directions, stable opacity 1, no long tasks, and no
  residual clone after an interruption. Non-participating cards now freeze their
  own transitions during mode changes so they cannot drift into the pile while
  fading out. The 140ms handoff fades the entire clone holder as one composite
  instead of fading clones independently; the owner's `/post/17/` video exposed
  lower clones showing through the top photo with the old approach. At the paused
  midpoint, all clones now retain opacity 1 while only the holder fades, and the
  screenshot no longer has photo-through-photo ghosting; DeepSeek V4.1 Flash
  1017 reviewed the shared-animation lifecycle and found no race or cross-gallery
  defect. Gallery captions are left-aligned and non-italic, with matching 0.04em
  letter spacing in clones and real cards (the mismatch previously made filenames
  look doubled during the fade). Photo Journal no longer styles stand-alone
  italic paragraphs as captions.
- Photo Journal pile height is now computed once from every photo's WebP header
  bytes (no pixel decode) and pinned, so flipping no longer shrinks the area when
  the current four are landscape; the exiting card fades out over 380ms as it
  slides back to the bottom. Web tests are 42/42 after adding header parsing.
- Android Via still slides the page when the next arrow is tapped: Via retracts
  its toolbar, the visible height grows, and Chromium rewrites the scroll offset
  because the article ends at the gallery. On-device probes exonerated focus,
  scroll anchoring, image remounting, pile height and the hit area; the pile no
  longer reflows. The owner decided on 2026-12-13 not to add trailing scroll room
  for this; the limitation and that decision are recorded in
  `docs/KNOWN_ISSUES.md`.
- Home/archive cards now show a preview image: front matter `cover` wins, otherwise
  the first usable body image (Markdown or migrated `<img>`), skipping fenced code,
  off-site links and icons narrower than 400px. Uses the 960/1600 derivatives, so
  the home page never decodes a 2560px original. 17 of the 18 migrated posts now
  get a thumbnail; the remaining one only has a 379px logo. Web tests are 51/51.
- The "latest entry" block uses the same preview image, keeping the `01` marker;
  posts without a usable image keep the original Metro grid graphic, so the hero
  never shows an empty frame. Covered by `FeaturedVisual` unit tests (52 total).
- Photo Journal performance pass 2: gallery-only 960/1600 px WebP variants are
  selected with one shared `sizes` rule across modes; the lightbox retains the
  original. New uploads generate variants, deletion removes them, and
  `npm run media:gallery-variants -- <media-root>` backfills existing media with
  sharp + atomic writes, continues after per-file failures, and reports them at
  the end. Missing variants fall back to originals even when the 404 happens
  before hydration (verified with a real renamed-file 404). The baseline 10 fast
  switches spent 1837ms in image
  decode; variants reduced that to 31ms. A subsequent 20-switch run recorded 0
  long tasks and 9.7ms total decode, with sawtooth heap recovery and no holder
  accumulation. Translation now uses compositor-friendly `translate`, large
  galleries skip unused View Transition styles, and known image ratios survive
  remounts instead of returning to a 4:3 placeholder.
- Post-review hardening: hidden header/back-to-top controls no longer take
  keyboard focus, scroll offsets follow the measured header height at every
  breakpoint, and Mermaid label colors composite translucent fills correctly.
- Mermaid node labels now derive near-black or near-white text from the node
  fill luminance, fixing the low-contrast labels in dark theme (measured
  minimum contrast 15.1:1 across the sample diagram in both themes).
- Math now uses KaTeX HTML output instead of native MathML. Web and admin load
  the KaTeX stylesheet; the private shell inlines it and reads fonts from the
  same-origin `/fonts/katex`. This fixes sans-serif `mtext` and Chromium's
  non-stretching radical. `rehype-katex` was replaced with a local rehype plugin
  because it pulled KaTeX 0.16 while the stylesheet was 0.19, which broke
  sub/superscript sizing; markup and CSS now share the pinned 0.19.1 version.
- Local DNS note: the owner's WLAN uses public DNS and cannot resolve the
  router's static `alpha*.polaristation.fun` records. The records and service
  are intact. Verify from this machine with the private LAN/VPN path:
  `curl --resolve alpha.polaristation.fun:443:<staging-host> ...` (or Node
  `lookup` overrides). A 29-check tunnel verification script covered public
  pages, admin SPA, auth, drafts/media/stats/publish APIs, private routes and
  security boundaries.
- Staging runs the full publication build (2026-12-05 15:56 CST) with
  `NORTHFRAME_WEB_OUTPUT_ROOT=/srv/northframe/storage/releases/current`.
  Two real server-side builds promoted 142 files each, rollback swapped
  `23c2b02466b4` ↔ `c2cc073aed54` correctly, public/admin/VanBlog all return 200
  and the console is clean.
- VanBlog remains the only production blog; the pipeline never touches it.

## Hard constraints

- Never restart, replace, migrate, expose, or cut over VanBlog without explicit
  owner approval. VanBlog is still the only production blog.
- Staging admin is private-LAN only (`alpha-admin.polaristation.fun`). Do not expose
  it to the public Internet or move it to a public hostname.
- Local development stays loopback-only. The earlier Tailscale test access is closed.
- Never commit `.env*`, real content/drafts, SQLite, cookies, tokens, passwords, SSH
  keys, uploaded media, or server secrets.
- No private-media or MCP API exists yet. Draft read/write, media upload/deletion
  and Northframe-only publication are implemented; VanBlog cutover is never implied.
- Preserve one visual language; do not wire Cherry/CodeMirror back in without an
  explicit decision.
- Do not merge `dev` into `main` or tag an Alpha release without owner confirmation.

## Staging deployment

- Host: private staging server (Fedora 43, Node 24.15); address omitted
- SSH: use an owner-managed key outside this repository (`ssh <deploy-user>@<staging-host>`)
- App: `/srv/northframe`
- Process: `systemctl --user northframe-alpha` (enabled, linger is on)
- Bind: `127.0.0.1:4100`
- Public: `https://alpha.polaristation.fun`
- Admin: `https://alpha-admin.polaristation.fun`
- DNS: private internal static A records point both names to `<staging-host>`

Caddy:

- Existing `*.polaristation.fun` block was extended with two host routes to
  `127.0.0.1:4100`
- VanBlog’s host block and `/etc/caddy/caddy.env` were not modified
- Backup: `/etc/caddy/Caddyfile.pre-northframe-20261204`
- The routes were loaded through the Caddy Admin API and also written to the
  Caddyfile, so they survive a Caddy restart
- `caddy validate --config /etc/caddy/Caddyfile` passes

Verified over real DNS/HTTPS:

- Public/admin return 200; titles are the public site and `Northframe Console`
- Admin asset and admin API on the public host return 404
- Login returns `__Host-` Secure cookies; session and overview return 200
- Media upload returns WebP and `/media` serves `image/webp` with immutable caching
- Desktop split shows Markdown source on the left and preview on the right
- Switching `split → single → split` preserves the current Markdown
- Preview and IR share Northframe heading/body/code typography
- Browser console has no CSP errors after the external Vditor icon-script fix
- VanBlog `https://blog.polaristation.fun/` still returns 200

Staging admin credentials are not stored in Git. The username is `polaris`; the
plaintext staging password was provided in the owner conversation and the scrypt
hash is in the host-only
`/srv/northframe/.env.production` (mode `600`). Do not copy the
password or `.env.production` into the repository.

## Local environment

- Local PowerShell Node processes were stopped by the owner because of abnormal CPU
  usage. No local dev server is assumed to be running.
- Start only when needed with `npm run dev`; web 3000, admin 5173, service 4100.
- `apps/web/out` currently contains the production build (13 pages), not the design
  preview gallery. Restore review pages with:

  ```powershell
  $env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
  npm run build --workspace @northframe/web
  npm run test:artifacts
  ```

## Editor implementation

- `apps/admin/src/editor/editor-layout.ts` decides `single` vs `split` from UA,
  pointer type, viewport width and aspect ratio (`nf-editor-layout` preference).
- `single` → Vditor `ir`; `split` → Vditor `sv` + preview.
- The editor is reinitialized when the mode changes; the current Markdown is
  captured before teardown so unsaved edits survive the switch.
- In split mode `.vditor-sv` is visible and `.vditor-ir` is hidden; in single mode
  the reverse. Both are controlled by `data-editor-layout`.
- Save/export:
  - IR: `serializeVditorIr()` (hard-break token, normalization)
  - SV: Vditor `getValue()` plus normalization
  - Untouched documents keep original bytes.
- Preview uses the same Northframe prose CSS as IR: 17px/1.95 body, shared heading
  scale, links, inline code, code blocks, tables, math and Mermaid.
- Vditor’s icon sprite is loaded externally with id `vditorIconScript`; do not
  revert to its inline injection (CSP).
- Admin HTML is `no-store`; hashed assets are immutable. Public HTML revalidates.
- Vite proxies `/api` and `/media` to 4100 and preserves Host.

## Server drafts

- `GET/PUT/DELETE /api/v1/admin/drafts[/:slug]`, admin host only, session +
  CSRF on mutations, no-store, 120 writes/10 min per admin/IP.
- `content/drafts/<slug>.md`, atomic temp+rename, symlink guard, 2 MiB/1000
  file limits; drafts root is rejected inside the public content or web roots.
- SHA-256 ETag + `If-Match`; create-only without `If-Match`; 409 returns
  `currentDigest`; per-slug serialized check-then-write (no last-write-wins).
- Workbench: real draft list, create/open/save, persistent conflict state with
  reload, IndexedDB stores slug + base digest for reload recovery.
- Custom Fastify error/not-found handlers must register **before**
  `await app.register(...)`; registering them afterwards left them inert and
  is covered by a 404-body regression test.
- Docs: `docs/DRAFTS.md`

## Media

- `POST /api/v1/admin/media`, authenticated + CSRF, admin host only
- `GET /api/v1/admin/media` lists files; `DELETE /api/v1/admin/media/:digest`
  refuses referenced files with 409 + `{ references }` (public posts + drafts
  are scanned), unlinks unreferenced files and prunes empty cd/ab directories
- 12 MiB upload limit, 40 MP input, long edge 2560, WebP quality 82
- Sharp decode/rotate/strip metadata; content-addressed SHA-256 paths under
  `storage/media`
- Atomic temp+rename, symlink guard; `/media` immutable caching
- Admin UI inserts the returned `/media/...webp`; avoids code/math/html blocks and
  falls back to the document end; the 媒体 panel lists and deletes files with
  two-step confirmation and exact reference locations
- Docs: `docs/MEDIA.md`

## Test and build baseline

- 126 total tests: 40 admin, 52 service, 28 web, 5 content, 1 script
- Public/private fenced code uses 192 lowlight grammars through
  `@northframe/ui/markdown-full`; the workbench preview uses 37 common grammars
  to keep the editor bundle small. Highlighted spans remain sanitized and use
  shared `--syntax-*` tokens.
- `npm run typecheck` passes
- `npm run test:production-build` passes
- `npm run verify:alpha` is the release gate
- `npm audit --omit=dev` reports 4 low-severity transitive KaTeX advisories
  (mitigated by `trust:false`; upstream lockfile issue remains)
- Public production home first-load ~161.6 KB Brotli; admin initial JS ~231 KB
  raw (~73 KB gzip); source/admin builds are precompressed
- Vditor runtime remains heavy: Lute ~581 KB gzip, Mermaid ~961 KB gzip, KaTeX
  ~74 KB gzip; first editor open with Mermaid is the main loading cost

## Not implemented / open

- Private reading-shell template parity and grant administration UI
- Media variants/AVIF, quotas; public media stays public-by-URL by design
- Draft deletion in the workbench UI
- Revision history/diff/restore for drafts
- Nested directives, GitHub-alert syntax, EXIF/lightbox galleries, structured
  milestone blocks (basic `:::` directives are implemented; see
  `docs/DIRECTIVES.md`)
- VanBlog migration dry-run is implemented (`docs/VANBLOG_MIGRATION.md`): 16
  public posts, 1 private post, 3 unpublished Markdown, 208 media files. Remaining
  blockers are private-password setup, aggregate-view import and owner review.
  Math/Mermaid now render on public pages; the server-rendered private page has
  no client hydration, so Mermaid there remains source-only.
- MCP server (design only)
- Real-device Chinese IME/keyboard and sustained typing benchmarks
- Production admin is a systemd **user** service on staging; root systemd unit exists
  as a template in `deploy/northframe.service` for production
- Alpha tag `v0.1.0-alpha.2` is created and `dev` is merged to `main`;
  any further feature work continues on `dev`.
- `v0.1.0-alpha.2` fixes the precompressed-HTML CSP hashing bug that prevented
  hydration in alpha.1 (theme toggle inert) and aligns narrow-screen code blocks.
  A regression test covers gzip/brotli CSP hashing.
- Local dev is intentionally stopped; do not start it without checking owner intent

- Admin UI consistency review (2026-12-14): `7926ee5`, `45a9675` and `689d704`
  align workspace padding/title scale, wide media layout, eager hint styles,
  explicit primary/disabled buttons, status/danger colours, table overflow,
  dialog focus/Escape/restore, navigation/live-region semantics and Vditor theme
  following. Light/dark staging screenshots show no overflow or console errors;
  picker focus restoration and light/dark Vditor switching were exercised. Full
  regression: service 82, admin 52, web 58, content 12, root scripts 2. Remaining
  design debt (Editor Lab action-bar IA, native confirm/prompt, app-bar theme
  ownership, forced-colors and real 360 px review) is recorded in `docs/ADMIN.md`.

- Admin overview and account work (2026-12-14, `f72bb31` plus follow-up):
  概览 moved to the top and now summarizes public/unlisted/draft counts,
  categories/tags, public/private media storage, aggregate views, current and
  previous release, five recent updates, site-settings state and account/MCP
  status. The header uses a Windows-8-style user tile and a dropdown with 用户设置 /
  站点设置 / 注销. `#/account` changes the username and/or password after verifying
  the current password, revokes all sessions and returns to login; a SQLite
  `admin_account` override takes precedence while environment credentials remain
  the reset path. MCP remains design-only with a disabled credential action.
  Service 86 tests, admin 52, web 58, content 12, root scripts 2; typecheck clean.

- Phase E comments/guestbook (2026-12-15, `912cded`): SQLite `comments` and
  `comment_blocklist`, public pending-first submission with honeypot, 2.5 s
  minimum submit time, per-page/IP + global IP rate limits (HMAC salt from
  `admin_metadata`, no IP storage), reviewed-only public GET, replies to approved
  comments, admin pending/approved/rejected/all queue with page filter, bulk
  approve/reject/delete and blocklist editor. Article pages append the client
  comment section; `/guestbook/` uses page key `guestbook`. Default site
  navigation and staging `content/site.yaml` now include 留言板; staging release
  `b01079e51896` (650 files) promotes it. Staging end-to-end verified: submit →
  pending → approve → public display with newline/website link → reply mode →
  delete. Service 90 tests, admin 52, web 58, content 12, root scripts 2;
  typecheck and production/artifact builds pass.

- Phase F operations (2026-12-15, `e352970`): streamed tar.gz backups of
  content/media/SQLite `VACUUM INTO` snapshot with sidecar SHA-256 manifest and
  admin list/create/download/verify/delete; restore verifies checksum, creates a
  safety backup, rejects unsafe paths and swaps content/media while staging the
  DB snapshot for next-start application. Release history keeps the last four
  archived releases and supports direct rollback by `releaseId` from the publish
  panel. Audit log records actor/action/target/time (max 5,000) without bodies;
  **审计** view filters it. Staging backup created (210.3 MB, 622 files) and
  verified; staging audit shows backup create/verify. Service 93 tests, admin 52,
  web 58, content 12, root scripts 2; typecheck/build pass.

- Editor Lab shell refresh (2026-12-15, `6da755c`, `2319cab`): top bar now only
  has 保存草稿 / 发布 ▾ / 更多 ▾; left panel switches 文档/媒体 and right panel
  switches 信息/预览; template and image ownership live in 信息; layout lives in
  the status bar; duplicate editor theme button removed (app bar owns theme and
  Vditor listens to `nf-theme-change`). Also replaced the remaining native
  confirm/prompt flows (revision restore, duplicate slug, orphan cleanup) with
  inline controls in `bbb8ee8`, added app-bar theme toggle and forced-colors
  rules. README/README_EN rewritten with screenshots in `docs/assets/readme/`;
  project license set to MIT (`LICENSE`).

## Next plan (2026-12-15)

Branch `dev` is in sync with `origin/dev` after phases A–F, the admin UI
consistency review, the overview/account work, the Editor Lab shell refresh and
the README/screenshot/license pass. Staging runs the latest admin bundle; public
web release is `b01079e51896` (650 files, includes `/guestbook/` and 留言板
navigation).

**Production-test deployment (2026-12-15):** a separate Northframe instance is
now live for owner review at `https://northframe.polaristation.fun` /
`https://northframe-admin.polaristation.fun` via private host → reverse-proxy
tunnel → public Caddy. Local source `/srv/northframe`, data `/var/lib/northframe`,
port `127.0.0.1:4200`; units `northframe-prod` and the tunnel client service
(`systemctl --user`). Fresh SQLite DB with migrated content/media; admin password
generated on server in a mode-600 file outside the repository. Internal and
public host addresses, tunnel endpoints and credential paths are intentionally
omitted from tracked docs. `blog.polaristation.fun` and VanBlog are untouched;
see `docs/DEPLOYMENT.md` for generic topology and verification details. Next:
owner review of this test host, then MCP Phase M0; defer final `blog.` cutover
until separate approval.

**Production-test SEO release (2026-12-15):** commit `6a2b744` added full
site-wide Open Graph/Twitter metadata, default 1200×630 `public/og-default.png`
with SVG fallback, JSON-LD (`WebSite`/`Person` on all pages;
`BlogPosting`/`BreadcrumbList` on posts), canonical URLs for all static pages,
`/search/` `noindex, follow`, fallback favicon/Apple icons, and `<article>` on
the default Metro and Project Log templates. `seo.author` defaults to `Polaris`
and is editable in settings. Published on the production-test instance through
the console API to release `b95cdfc50f2c` (655 files; previous
`d74bb4a1309f`), confirming the build/promote pipeline on that host. Verified
live over HTTPS: canonical/OG/Twitter/icons on home/archive/guestbook/posts,
Search `noindex`, SVG post cover falls back to `/og-default.png`, JSON-LD parses
with escaped markup, CSP hashes cover inline JSON-LD, and `/og-default.png` +
favicon assets return 200. Local checks: `npm run typecheck`, `npm test`
(**223/223**: root 2, admin 52, service 93, web 64, content 12) and
`npm run test:production-build` passed. VanBlog remained HTTP 200 and healthy.

**Performance/accessibility follow-up (2026-12-15):** SingleFile captures of the
PageSpeed Insights reports (captured before the SEO release) showed desktop
`100/96/100/100` and mobile `97/96/100/100` for
Performance/Accessibility/Best Practices/SEO. Commit `eafc56a` fixed the
light-theme contrast failures by darkening `--muted`/`--faint` (WCAG AA tokens
test added), added `--accent-soft-ink` for category labels, re-encoded gallery
derivatives at WebP quality 72/effort 6 with `--force` backfill support, and
added `fetchPriority="high"` to the featured image. The production-test instance
was rebuilt, all 386 existing gallery variants were regenerated (sample 960 px
files: `91.7 KB → 66.7 KB` and `113.1 KB → 74.9 KB`), and release
`3ffbfd150fd2` (657 files, previous `b95cdfc50f2c`) was promoted through the
console API. Local checks: typecheck, `npm test` **226/226** (root 2, admin 52,
service 93, web 67, content 12) and `npm run test:production-build` passed.
Remaining PageSpeed opportunities: render-blocking CSS (~90 ms mobile),
unused/legacy JavaScript (~38 KiB), and two minor long tasks; VanBlog stayed
HTTP 200 and healthy.

**Cover title backdrop, crop position and admin link fix (2026-12-15):** commit
`b112400` + `8678c94` added a cover-backed article title header across all five
templates (Photo Journal's separate cover figure removed), with a theme-aware
translucent gradient scrim (white 58%→100% in light, dark `#06080a` 58%→100% in
dark) and optional centre-relative `coverPosition: {x, y}` front matter
(`-50..50` object-position offsets). The article editor shows a draggable
preview card plus X/Y sliders and reset; zero offsets are omitted from YAML.
Article-list and “线上页面” links now use `site.publicOrigin` from the admin
overview instead of relative paths on the admin host. Production-test release
`71dff673fda4` (687 files, previous `e9eed14342e8`) was promoted through the
console API; live light/dark screenshots and the admin crop preview were
verified, and `b112400`/`8678c94` plus docs are on `dev`. Final checks:
`npm run typecheck`, `npm test` **232/232** (root 2, admin 54, service 93, web
70, content 13) and `npm run test:production-build` passed.

**Public beta release prep (2026-12-15):** versions across the root/workspaces,
`package-lock.json` and `/api/v1/health` are bumped to `0.1.0-beta.1`; README
badges/status link the public test host and GitHub; `SECURITY.md` is updated for
beta; `docs/BETA_RELEASE.md` is the release note/checklist; `docs/ALPHA_RELEASE.md`
is marked historical. Public GitHub remote added and `origin` dual-push URLs
configured. `main` is fast-forwarded from `dev`, annotated tag
`v0.1.0-beta.1` is prepared, and a draft GitHub prerelease is created for owner
publication. Checks remain `typecheck`, `npm test` 232/232 and
`npm run test:production-build` pass. Note for public repo hygiene: the tracked
docs contain internal deployment notes (LAN/public IPs, server paths and SSH key
filenames) but no passwords, private keys, tokens, SQLite, content or media.

**Security audit hardening (2026-12-16):** fixed all seven Medium findings and
the actionable Low items from the independent read-only audit: route-scoped
Origin/Fetch-Metadata enforcement (admin API adminOrigin + `same-origin`, public
writes publicOrigin), bounded LRU limiter with pinned global admin-login and
per-private-article unlock buckets, comment read limit/queue caps/strict ID,
transactional backup restore with tar header checksum + streamed archive hash +
failure rollback + 0600 pending DB + post-restore write lock, shared publish
build/rollback single-flight + rollback rate limit, rendered-resource-only
private media authorization, normalized media reference scans including private
articles, AVIF(`heif`/`av1`) policy, strict draft YAML, admin website https link
filter, admin CSP meta/header alignment and entity-safe preview sanitizer,
URL-pathname reserved-route validation, webOutputRoot ancestor rejection, 0700/0600
sensitive state and systemd build-dir write paths. Tracked deployment/handoff
docs were generalized to remove private/public IPs, SSH key filenames and
credential paths. Checks: `npm run typecheck`, `npm test` **253/253** (root 2,
admin 57, service 111, web 70, content 13), and `npm run test:production-build`
pass. The security-hardening commit was rebuilt and deployed to the
production-test host (service/admin active, `/api/v1/health` returns
`0.1.0-beta.1`, live admin CSP header/CSP meta updated, public-origin admin login
and admin-origin public writes and same-site fetch metadata all return 403, web
release remains `91bb4e474142`); `/home/polaris/northframe-prod-data` and its
storage/backups/content directories are 700 with SQLite/WAL/SHM 600. Tracked
docs history was scrubbed for internal/public IPs, server paths, SSH key names
and credential filenames; rewritten `dev`/`main` and tags were force-pushed to
both remotes, and `v0.1.0-beta.1` points at the hardened commit. GitHub draft
Release still needs owner publication/tag confirmation. No changes to VanBlog,
DNS or Caddy.

The owner confirmed **MCP is the next strategic focus** with strict permission
limits; the other improvement items are accepted into the plan. Detailed design:
`docs/MCP.md`; package order: `docs/ROADMAP.md` Phase 4 / 4.6.

**MCP M0 implementation (private branch):** work is on local branch `feature/mcp`
and must only be pushed to the internal personal remote `origin`
(`git.polaristation.fun`), never to GitHub. `origin` no longer has a GitHub
pushurl and `.git/hooks/pre-push` blocks GitHub pushes unless
`ALLOW_GITHUB_PUSH=1` is explicitly set; the public GitHub repo remains at the
pre-MCP commit `b98bca7`. MCP M0–M3 plus optional `media:read` public metadata are implemented:
`mcp_tokens` / `mcp_approvals`, HMAC token lifecycle (`nfmcp_<lookup>_<secret>`,
pepper `NORTHFRAME_MCP_TOKEN_PEPPER`), admin token list/create/revoke APIs,
stateless Streamable HTTP `POST /mcp` with official SDK `1.32.2`, public
`public:read` tools (`search_posts`, `list_posts`, `get_post`, `list_taxonomy`,
`get_site_info`), draft tools (`list_drafts`, `get_draft`, `preview_draft`,
`create_draft`, `update_draft`), publish/rollback request tools with console
human approval queue (`approve` executes via existing build/rollback manager
only after atomic single-use claim; expires in 15 min default/60 max), public
media metadata `list_public_media`, Account → MCP token + approval UI and tests.
MCP remains disabled by default via `NORTHFRAME_MCP_ENABLED=false`; comment
moderation/stats tools remain optional M4 follow-ups. The public GitHub repo
still has no MCP branch/commits; follow the branch-only internal push rule above.

1. Resume: read `docs/MCP.md`, `docs/ROADMAP.md` (Phase 4 + 4.6), and the "Phase F
   operations" bullet above; then run `npm run typecheck` and `npm test`.
2. **P0 reliability before enabling more**: run a real restore drill on a
   disposable local/staging copy (content + media + pending SQLite snapshot +
   restart), add scheduled backups, retention and offsite guidance; prepare the
   separately-approved VanBlog cutover checklist without touching production.
3. **MCP delivery order** (`docs/MCP.md`):
   - M0 token lifecycle + Account → MCP UI + audit + kill switch
   - M1 public read-only MCP (`public:read` bearer token required, no tokenless
     endpoint, private/draft isolation, chunking, rate/output caps)
   - M2 `drafts:read` / `drafts:write` through the validated draft service
   - M3 human-approved `publish:run` / `release:rollback` requests with console
     approval queue and single-use expiry
   - Never grant tokens token management, filesystem/shell, backups/restore,
     account/site settings changes or audit access. Never reuse admin sessions.
4. **P1 polish**: real 360/390 px mobile + accessibility pass; split
   `vditor-workbench.tsx` into hooks/components and remove dead Cherry/EditorLab
   CSS; trash list/restore/permanent cleanup; revision diff; comments admin
   pagination/search/notifications; taxonomy alias/dry-run rewrite; private pages
   site settings; optional self-hosted analytics without relaxing CSP.
   Also planned: **lightweight collaborators / guest authors** (author metadata,
   owner-managed profiles, public bylines, optional off-by-default submission
   queue with owner review; no multi-admin/multi-tenant model) — details and
   boundaries in `docs/ROADMAP.md` Phase 4.7.
5. **P2 hardening**: audit pagination/export + failed-login events; document
   in-memory rate-limit reset behavior; dependency audit and CI `verify:alpha`.
6. Open items: revision-history screenshot needs an owner-approved staging write;
   Via toolbar scroll quirk accepted in `docs/KNOWN_ISSUES.md`.
7. Production is still VanBlog. The additive `northframe`/`northframe-admin`
   test host routes are live; no `blog.polaristation.fun` DNS/Caddy/cutover work
   without separate owner approval.

## Useful commands

```sh
npm run verify:alpha
npm run dev
npm run check:editor-fidelity -- --dir "I:\Backup\Vanblog"

# staging status (SSH key/user/host are owner-managed outside this repo)
ssh <deploy-user>@<staging-host> \
  "systemctl --user status northframe-alpha --no-pager"

# Caddy validation (read-only, no sudo needed)
ssh <deploy-user>@<staging-host> \
  "/usr/local/bin/caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile"
```

## Documentation map

- `docs/IR_EDITOR.md` — editor modes, fidelity, mobile caret, security
- `docs/DRAFTS.md` — versioned draft API, storage, conflict model, workbench
- `docs/PUBLISH.md` — draft promotion, scanned atomic builds, rollback
- `docs/PRIVATE.md` — password-protected articles, scoped grants, rotation
- `docs/TEMPLATES.md` — per-article layout selection and writing rules
- `docs/DIRECTIVES.md` — `:::` callouts, details and gallery syntax
- `docs/MEDIA.md` — WebP upload, storage, serving
- `docs/DEPLOYMENT.md` — production topology, Caddy, systemd, staging
- `docs/ALPHA_RELEASE.md` — Alpha scope and release checklist
- `docs/DESIGN_SYSTEM.md` — UI tokens and consistency rules
- `docs/AUTHENTICATION.md` — auth/cookie/CSRF model
- `docs/ROADMAP.md` — phases and cutover restriction
- `docs/EDITING_AND_TYPOGRAPHY.md` — long-form requirements
