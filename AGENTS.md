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
- `apps/admin`: authenticated console with unified article editing (the `@northframe/editor` core for both published articles and versioned server drafts, new-article-as-draft creation, public/private promotion, draft deletion, IndexedDB local recovery, published revisions), media library, settings, comments, backups and MCP panels. The legacy standalone Editor Lab page and Vditor/Cherry/CodeMirror editor wrappers and dependencies were removed; do not reintroduce them.
- `apps/service`: Fastify static hosting for public/admin hosts, privacy-friendly view counts and comments, admin authentication/CSRF, WebP media + article-scoped private media, drafts/articles, backup/restore and the scanned atomic publish/rollback pipeline
- `packages/content`: YAML/Zod content loading
- `packages/editor`: git submodule from the standalone `PolarisYu/Northframe-Editor` repository providing `@northframe/editor` (block-aware Markdown editor with instant/source/split/preview modes, adapter-driven preview, anchor scroll sync). Edit and test the editor in its standalone repository, then update the submodule commit in Northframe.
- `packages/article-view`: shared article template shell components used by the public site and editor preview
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
- Keep `@northframe/editor` as the only editor core for unified article editing (published articles + server drafts); do not reintroduce Vditor, Cherry Markdown, CodeMirror or a separate Editor Lab page. Host-specific rendering/upload/theme must go through `EditorAdapter`; the editor package must stay free of Northframe business imports.
- Articles route owns both editing modes: `#/posts/<slug>` edits a published article, `#/drafts/<slug>` edits a server draft; legacy `#/editor` redirects to `#/posts`. Draft saves must tolerate incomplete front matter; strict public-schema validation runs only on promotion and published-article saves. IndexedDB recovery lives in `apps/admin/src/editor/recovery.ts`, keyed `post:<slug>` / `draft:<slug>` (schema 2; legacy Editor Lab records are ignored).
- Keep the Windows RSC normalization step until the upstream fix is verified.
- Use `-LiteralPath` for PowerShell paths containing `[template]`.
- Keep `apps/web/lib/routes.ts` client-safe; `lib/content.ts` is Node-only.
- Strict Mode effects must survive setup/cleanup/re-setup.
- Production requires HTTPS; test-only static preview is loopback-only.
- The service uses an esbuild `createRequire` banner for YAML CommonJS interop.
- Never save/export Markdown from intermediate HTML/DOM: `@northframe/editor` edits source-preserving block offsets so hard breaks, task-list spacing, CRLF/LF and untouched blocks stay byte-exact. Keep block scanner/offset tests green and keep front matter outside the editor body.
- Keep the admin CSP (`img-src`/`media-src` self/data/blob, frame/object-src none,
  inline styles only) and `safePreviewHtml()` element removal; production must send
  the same policy as an HTTP header, not only the meta tag.
- Editor layout decisions belong in `editor-layout.ts`; extend its unit tests
  instead of adding new ad-hoc media queries. Desktop split shows anchored source + public
  template preview using `@northframe/editor`; single-column mobile uses the instant block
  editor. Preview template markup comes from `@northframe/article-view`; keep public
  viewport breakpoints (not pane container queries) in preview CSS.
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
