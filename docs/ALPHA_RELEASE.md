# Alpha release checklist

Status: staging is deployed and exercised over real DNS/HTTPS. Not yet tagged or
merged to `main`; waiting for owner approval.

## Scope of the first Alpha

Included:

- Static public frontend, article/archive/search/about pages
- Five design previews in the review build only
- Admin authentication, CSRF, sessions, rate limits and hostname isolation
- Vditor IR editor with adaptive single/split layout, fidelity serializer,
  mobile caret/toolbars and self-hosted assets
- Authenticated WebP media upload and immutable `/media` serving
- Production topology: Caddy dual hostname, systemd unit, precompressed static
  assets, Host-isolated Admin build

Not included, and must not be implied in release notes:

- Real article draft writing or publishing
- Private/password-protected article delivery
- Media deletion, private media, responsive image variants
- VanBlog migration or production cutover
- MCP server
- Zero-downtime deploy/release promotion

## Version candidate

```text
0.1.0-alpha.1
```

Do not tag or merge to `main` until the staging deployment passes the smoke tests.

## Release gate

```sh
npm ci
npm run verify:alpha
```

`verify:alpha` runs typecheck, all tests, the production build/artifact checks,
and the dependency audit.

## Staging deployment

The current staging instance is live:

```text
https://alpha.polaristation.fun
https://alpha-admin.polaristation.fun
```

It has passed public/admin Host isolation, login with `__Host-` cookies, desktop
source+preview, mobile IR, WebP upload, and VanBlog-still-200 checks. A future
production rollout should still follow `docs/DEPLOYMENT.md`. Remaining staging
verification:

1. `https://blog.example.com/` loads and uses immutable static caching
2. `https://admin.example.com/` serves the admin console, not the public site
3. `/assets/*` on the public hostname returns 404
4. Login, CSRF logout and two-tab session behavior work
5. Editor Lab opens, formula/Mermaid render, dark/light and mobile toolbar work
6. Media upload converts to WebP and the image renders from `/media`
7. Public admin APIs return 404 on the public hostname
8. `journalctl -u northframe` has no unexpected errors
9. Backup of `storage/` and `.env.production` exists
10. Rollback steps have been read and the previous build is available

## Documentation

- `README.md` / `README_EN.md`
- `docs/DEPLOYMENT.md`
- `docs/MEDIA.md`
- `docs/IR_EDITOR.md`
- `docs/SESSION_HANDOFF.md`

## After Alpha

Versioned drafts, the scanned atomic publication pipeline, aggregate console
statistics, password-protected private articles with scoped grants, and
article-scoped private media are implemented on `dev`; see `docs/DRAFTS.md`,
`docs/PUBLISH.md` and `docs/PRIVATE.md`. The next milestones are private
reading-shell template parity, per-article templates and the VanBlog migration
design. VanBlog stays untouched throughout Alpha.
