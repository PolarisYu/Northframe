# Northframe agent guide

Start with `docs/DEVELOPMENT.md` as the canonical technical handoff. Also read
`README.md`, `SECURITY.md`, `docs/DESIGN_SYSTEM.md`, `docs/MEDIA.md`,
`docs/DEPLOYMENT.md`, and `docs/ROADMAP.md` before changing code. Private
operational handoffs and local-environment runbooks are intentionally kept
outside this repository.

## Non-negotiable constraints

- Do not restart, replace, migrate, shut down, or alter existing production or
  legacy services without an explicit owner-approved operation.
- Keep real content, drafts, `.env`, credentials, SSH keys, tokens, sessions,
  SQLite files, and uploaded media out of Git.
- Media uploads must stay authenticated + CSRF-protected, decode real image bytes
  through sharp, write only under `NORTHFRAME_MEDIA_ROOT`, and use the
  content-addressed atomic writer. Never trust client filenames or MIME types.
- Do not represent planned editor, private-article, Mermaid, math, migration,
  or MCP designs as completed features.
- Admin writes must not be enabled before authentication, CSRF, safe atomic
  writes, and relevant tests are implemented. Draft writes, article editing,
  promotion, private publishing, release build and rollback all follow this rule.
- Keep the product boundary: Northframe is a single-owner personal blog, not a
  general multi-tenant CMS/Agent platform. MCP stays optional and default-off.
- Public builds must read public-only input. Do not build combined output and
  then attempt to hide private/draft content by deleting a few files.
- Do not weaken Host/Origin/Fetch-Metadata, CSP, HTTPS, or trusted-proxy rules
  to make a client, MCP integration, or preview easier.
- Do not kill unknown Node processes or delete unfamiliar user work.

## Current architecture

- `apps/web`: Next.js 16.5 static public site and design previews
- `apps/admin`: authenticated console with the Vditor draft workbench (versioned drafts), published-article editor and revisions, media library, settings, comments, backups and MCP panels. On `feature/northframe-editor` the published-article editor uses `@northframe/editor` (block-aware editor package); Vditor 4.0.1 remains only for the Editor Lab draft workbench until that migration completes. Legacy Cherry/CodeMirror prototypes and dependencies were removed on 2026-12-16.
- `apps/service`: Fastify static hosting for public/admin hosts, privacy-friendly view counts and comments, admin authentication/CSRF, WebP media + article-scoped private media, drafts/articles, backup/restore and the scanned atomic publish/rollback pipeline
- `packages/content`: YAML/Zod content loading
- `packages/editor`: standalone `@northframe/editor` block-aware Markdown editor package (instant/source/split/preview modes, adapter-driven preview, anchor scroll sync)
- `packages/ui`: shared Metro design tokens/CSS, shared Markdown pipeline and rich directive renderer
- `examples/content`: synthetic public/private/draft canaries
- `scripts`: build normalization and artifact/security checks

Node.js 24 and npm workspaces are required. SQLite is built into Node.
Markdown is sanitized data, not executable MDX. Current CSS is native CSS,
not Tailwind.

## Required workflows

Install reproducibly with `npm ci`. Typical verification:

```sh
npm run typecheck
npm test
npm run test:artifacts
npm run test:production-build
```

The last command rebuilds without design previews and verifies route, navigation,
and asset exclusion. To restore the review build afterwards in PowerShell:

```powershell
$env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
npm run build --workspace @northframe/web
npm run test:artifacts
```

Development uses loopback only:

- web `3000`
- service `4100`
- admin `5173`
- optional static review `4200`

Do not assume old-session processes are running or stop processes you did not start.

## Project-specific gotchas

- Development and verification commits stay on `dev`; merge to `main` only after owner confirmation.
- Read `apps/web/AGENTS.md` and installed Next.js docs before web changes.
- Use `page.preview.tsx` / `layout.preview.tsx` for design-only routes.
- Keep `@northframe/editor` as the target editor core for the published-article editor; migrate the remaining Editor Lab draft workbench off Vditor before merging to `main`, then remove the legacy wrapper. Do not reintroduce Cherry Markdown or CodeMirror.
- Keep the Windows RSC normalization step until the upstream fix is verified.
- Use `-LiteralPath` for PowerShell paths containing `[template]`.
- Keep `apps/web/lib/routes.ts` client-safe; `lib/content.ts` is Node-only.
- Strict Mode effects must survive setup/cleanup/re-setup.
- Production requires HTTPS; test-only static preview is loopback-only.
- The service uses an esbuild `createRequire` banner for YAML CommonJS interop.
- Never save/export Editor Lab's legacy Vditor IR with `getValue()` alone: Lute drops `<br>` hard breaks
  and grows task-list spacing. Use `serializeVditorIr()` and rerun
  `npm run check:editor-fidelity -- --dir "<vanblog-backup-dir>"` after serializer changes.
  The new `@northframe/editor` package bypasses this by preserving exact source block offsets;
  do not add new features to the legacy Vditor wrapper.
- Keep the admin CSP (`img-src`/`media-src` self/data/blob, frame/object-src none,
  inline styles only) and `safePreviewHtml()` element removal; production must send
  the same policy as an HTTP header, not only the meta tag.
- Editor layout decisions belong in `editor-layout.ts`; extend its unit tests
  instead of adding new ad-hoc media queries. Desktop split shows anchored source + public
  template preview using `@northframe/editor` (published-article editor) or Vditor SV source +
  preview (legacy Editor Lab until migrated). Do not let both SV and IR panes render at
  once, and switch modes by reinitializing with the current Markdown.
- `sharp` is the only native dependency. Keep the 12 MiB upload, 40 MP input and
  2560 px long-edge limits unless a tested product decision changes them.
- Web and admin builds generate `.br`/`.gz` siblings and the service serves them
  via `preCompressed: true`; keep hashed `_next/static`/admin `assets` immutable
  and HTML revalidating. Do not commit the generated `out` tree.
- Production serves the admin SPA only for the configured admin hostname via a
  host-constrained static route. Keep `NORTHFRAME_SERVE_ADMIN_STATIC` off in local
  dev unless specifically testing deployment.

## Documentation and reporting

After changing behavior, update both README files, `docs/DEVELOPMENT.md`, and
relevant roadmap/security/known-issue documents. Record actual test output rather
than copying old counts. Clearly distinguish implemented, verified, designed,
and unverified work in owner-facing reports.
