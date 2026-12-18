# Northframe beta release — v0.1.0-beta.2

Status: **prepared for the second public beta release (2026-12-17).**
Version `0.1.0-beta.2`; release notes below are ready to publish once the
maintainer confirms the tag and GitHub release.

## Highlights since v0.1.0-beta.1

## Northframe

- **MCP interface (default off)**: optional Model Context Protocol endpoint at
  `POST /mcp` using the official `@modelcontextprotocol/sdk@1.32.2` stateless
  Streamable HTTP transport. Independent Bearer credentials
  (`nfmcp_<lookup>_<secret>`, HMAC-SHA-256 with deployment pepper), explicit
  scopes, bounded output/body limits and per-token/per-IP rate limits. Tools:
  public search/list/get/taxonomy/site info, draft read/write/preview, public
  media metadata, and publish/rollback **request** tools that only create a
  short-lived pending approval; execution requires human approval in the
  console, is single-use, and release/rollback state is settled only after the
  real build finishes. Revoking a token cancels its pending approvals. MCP stays
  disabled unless `NORTHFRAME_MCP_ENABLED=true` with a token pepper; never reuses
  admin sessions/cookies.
- **Vditor is the sole editor**: removed the early Cherry Markdown and CodeMirror
  prototypes, dead Editor Lab files, CSS and npm dependencies. The shared
  workbench shell is now `apps/admin/src/editor/workbench.css`; the admin bundle
  and lockfile are lighter and there is one editor save/sanitization path.
- **Code block experience**: shared public/admin Markdown rendering now wraps
  fenced code in an OpenCode-style header with borderless 16px SVG language
  logos (38 MIT-licensed OpenCode file-type icons, self-hosted with a monochrome
  fallback) and language name, optional filename annotations (`title="..."`,
  `filename=...`, bare path or `lang:path`), a one-click copy button with
  clipboard fallback, and automatic client-side collapse for long blocks.
  Expansion matches the body `:::details` disclosure motion: 200ms
  `max-height` easing, 160ms gradient fade and rotating chevron. Horizontal code
  scrolling no longer traps vertical wheel events: wheel input over collapsed,
  expanded or short blocks continues scrolling the page/preview pane. Static/no-JS
  output retains the complete code and interactive controls appear only after
  hydration; logo SVG attribution is recorded in `THIRD_PARTY_NOTICES.md`.
- **Review hardening**:
  - fixed Editor Lab private-upload stale ref so private images cannot be
    uploaded to the public media store;
  - published-article editor now uses `serializeVditorIr()` (preserves `<br>`
    hard breaks) and `safePreviewHtml()` preview sanitization;
  - removed the unauthenticated global login lock bucket in favour of per-IP,
    per-IP/account and IPv4 `/24` / IPv6 `/64` subnet limits so remote
    wrong-password traffic cannot lock the administrator out;
  - unified draft/article mutation locks; promoting over an existing public
    post requires its current `If-Match` digest and snapshots the previous
    bytes into revisions;
  - media reference scanning/deletion now includes `content/site.yaml` assets,
    and large underived migrated media is listed instead of hidden;
  - new article views and stats work without a service restart;
  - backup restore refuses during active publish/rollback and reports that a
    fresh publish is required afterwards;
  - build canary scanning combines built-in sentinels with dynamic
    titles/summaries/password hashes/private-media URLs/long body lines from the
    configured drafts and private roots;
  - public HTML 404 uses the static `404.html`, non-raster `/media/` files send
    `Content-Disposition: attachment`, sitemap URLs use trailing slashes and
    include `/about/` and `/c/tools/`;
  - Linux build timeouts kill the whole detached process group;
  - retired third-party illustration/real-photo demo assets were removed and
    replaced with tiny local synthetic SVG placeholders;
  - mobile article chapter TOC disclosure now renders below the cover-backed
    title header, so expanding it cannot stretch/re-crop the cover backdrop;
    it reserves a 32px bottom gap before the first body element, and desktop
    sidebar TOC behavior is unchanged.
- **Engineering**: added GitHub Actions CI (`typecheck`, `test`,
  `test:production-build` for `main`/`dev`) and reconciled stale docs with the
  current implementation.

## Verification

- `npm run typecheck` — pass
- `npm test` — **283/283** pass (root 2, admin 56, service 129, web 83,
  content 13; includes MCP protocol/approval/revocation, admin layout,
  split-preview scroll-sync, code-block metadata/icon/copy/collapse/wheel and
  mobile article cover/TOC layout tests)
- `npm run test:production-build` — pass (artifact isolation and design-preview
  exclusion scans)
- Test-station browser verification (2026-12-17/18; releases `7ef03e5ac2f7`,
  `2dbe4f27777d`, `64a776bdb38c` and `1992e7b4d843`, 736 files) — baseline
  **20/20** on public `/post/13/` + admin Editor Lab preview (filenames,
  Clipboard API + `execCommand` fallback, mobile targets/no overflow);
  refinement **14/14**: borderless 16px SVG logos with brand colours +
  monochrome fallback, details-matched 200ms max-height transition with
  intermediate animation samples, 160ms gradient fade, 180° chevron rotation,
  copy and admin preview parity; wheel pass-through **4/4**
  (collapsed/expanded/short public blocks + admin preview pane); mobile cover
  TOC **4/4** (390px: header stays 524px when TOC expands 31→308px, cover
  background stays matched, desktop sidebar TOC retained) on release
  `1992e7b4d843`; spacing follow-up **2/2** on release `79dd44356819` (closed
  and open TOC both leave 32px before the article body, first H2 clears the TOC
  bottom); no runtime exceptions
  (excluding the pre-existing admin `/favicon.ico` 404)
- Production-test host: `https://northframe.polaristation.fun`; admin:
  `https://northframe-admin.polaristation.fun`
- VanBlog production remains separate and untouched.

## Not included / known limitations

- **MCP is default-off**: this beta ships the code and console management UI,
  but `NORTHFRAME_MCP_ENABLED=false` unless explicitly configured with
  `NORTHFRAME_MCP_TOKEN_PEPPER` and an allowed MCP/admin hostname. Comment
  moderation and stats MCP tools remain optional follow-ups.
- The existing VanBlog blog remains the production blog; final DNS/Caddy cutover
  requires separate owner approval and a restore/cutover rehearsal.
- No zero-downtime deployment or multi-host orchestration yet.
- Scheduled backups, retention/offsite automation and a disposable-host restore
  drill remain follow-up work.
- Private runtime pages use a dedicated lightweight shell rather than full
  template parity.
- Single-administrator authentication only; multi-user RBAC, MFA and recovery
  codes are not implemented in beta. Lightweight guest-author collaboration is
  planned in `docs/ROADMAP.md` Phase 4.7, not included in this beta.
- Restoring a backup that includes SQLite requires a service restart; mutations
  are rejected with 503 until then; static output must be republished after a
  restore.
- Real-device Chinese IME/keyboard and sustained typing checks on iOS/Android
  remain follow-up validation for the Vditor editor.
- Upstream low-severity markdown/math dependency advisories remain tracked for
  dependency review.

## Quick start

```sh
npm ci
npm run dev
```

See `README.md` / `README_EN.md` for screenshots and the feature tour, and
`docs/DEPLOYMENT.md`, `docs/ADMIN.md`, `docs/MEDIA.md`, `docs/TEMPLATES.md`,
`docs/MCP.md` and `docs/ROADMAP.md` for details.
