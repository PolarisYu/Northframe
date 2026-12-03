# Northframe

**A sharp, content-first publishing system.**

Northframe is the publishing engine behind Polari_S_tation. It combines a
Next.js static public site with a small private authoring and statistics service.
Its visual language mixes NextMe-inspired whitespace and typography with
Metro-inspired square corners, grids, rules, and restrained motion.

> Status: early alpha foundation. The existing production blog is intentionally untouched.
> The editor, publishing pipeline, private-article delivery, migration, and MCP
> implementation are still being built; documentation does not imply they are complete.

## Principles

- Markdown files are the source of truth for articles, drafts, and pages.
- Public posts are statically generated; no database sits on the article read path.
- Real content, drafts, credentials, sessions, and uploaded media stay out of Git.
- Private articles are built separately and never included in public artifacts.
- The first release has no comments, Redis, PostgreSQL, Waline, or Kroki service.
- Security controls are tested as product features, not added after deployment.

## Workspace

- `apps/web` — static public Next.js frontend and interactive design lab
- `apps/admin` — private administration UI (currently a no-write placeholder)
- `apps/service` — Fastify static hosting, statistics, and future authoring APIs
- `packages/content` — validated content schemas and Markdown loading
- `packages/ui` — shared Metro design tokens and components
- `examples/content` — synthetic public/private/draft canary fixtures
- `scripts` — build normalization and security/artifact checks

Real content belongs in `content/`; runtime state belongs in `storage/`.
Both paths are ignored by Git.

## Requirements

- Node.js 24
- npm 11 or newer

The project uses exact dependency versions and a committed npm lockfile.
Runtime SQLite uses Node's built-in `node:sqlite`; no native database module is
required.

## Local development

```sh
npm install
npm run dev
```

Loopback endpoints:

- Public frontend: http://localhost:3000
- Design lab: http://localhost:3000/design/
- Authoring console placeholder: http://localhost:5173
- Service health: http://localhost:4100/api/v1/health

Development binds to loopback. Do not expose these processes to the LAN or the
Internet during this phase.

### Design previews

The lab currently has dedicated interactive routes for:

- `/design/metro-technical/`
- `/design/editorial-serif/`
- `/design/swiss-research/`
- `/design/photo-journal/`
- `/design/project-log/`

Preview routes use `page.preview.tsx` and `layout.preview.tsx`. Production builds
exclude those routes, their navigation entry, and design-only image assets.
For a review build that explicitly includes them:

```powershell
$env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
npm run build --workspace @northframe/web
```

## Verification

```sh
npm run typecheck
npm test
npm run test:artifacts
```

`npm run test:production-build` additionally rebuilds without design previews and
verifies their routes, navigation, and assets are absent.

The public artifact check scans every generated file for private/draft canaries
and browser sourcemaps. The Markdown tests cover executable HTML, event handlers,
dangerous URLs, embedded documents, and safe content preservation.

See `SECURITY.md` before enabling any write operation or non-loopback listener.

## Documentation

- `SECURITY.md` — boundaries and alpha security gates
- `docs/ROADMAP.md` — implementation phases and cutover restrictions
- `docs/EDITING_AND_TYPOGRAPHY.md` — long-form mobile editing and layout requirements
- `docs/OPEN_SOURCE_REFERENCES.md` — reusable projects and evaluation decisions
- `docs/MCP.md` — scoped model-integration design and security gates
- `docs/KNOWN_ISSUES.md` — upstream bugs and tested workarounds

## References

- NextMe: https://github.com/hamster1963/NextMe
- Original site: https://buycoffee.top/

See `THIRD_PARTY_NOTICES.md` for attribution requirements. NextMe is cloned
outside this repository as a read-only reference and is not a workspace package.
