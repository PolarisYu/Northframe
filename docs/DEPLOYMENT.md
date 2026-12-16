# Production deployment (initial Alpha)

Status: the service can host the public export and the admin SPA on two separate
hostnames. Caddy terminates TLS and forwards requests to the loopback service.
This is an initial single-host deployment, not a zero-downtime release system.

## Topology

```text
Internet
  │
  ├── https://blog.example.com  ─┐
  └── https://admin.example.com ─┤ Caddy (TLS, HTTP/2/3)
                                 │
                                 ▼
                       127.0.0.1:4100 Fastify
                       ├── public host  → apps/web/out, /api, /media
                       ├── admin host   → apps/admin/dist, /api, /media
                       └── SQLite + storage/media
```

The same Fastify process serves both hostnames. A host-constrained static route
serves the admin build only for `NORTHFRAME_ADMIN_ORIGIN`; requesting admin assets
on the public hostname returns 404.

## Prerequisites

- Linux host with Node.js 24 and npm 11
- Caddy 2 (or an equivalent HTTPS reverse proxy)
- DNS for both hostnames pointing at the host
- A dedicated `northframe` user
- `npm ci` with the committed lockfile

## 1. Install and build

```sh
sudo useradd --system --create-home --home-dir /srv/northframe northframe
sudo -u northframe git clone <repository> /srv/northframe
cd /srv/northframe
npm ci
npm run build
```

`npm run build` produces:

- `apps/web/out` — public static export with `.br`/`.gz` siblings
- `apps/admin/dist` — admin SPA and self-hosted Vditor assets with `.br`/`.gz`
- `apps/service/dist` — bundled Fastify service

Do not set `NORTHFRAME_INCLUDE_DESIGN_PREVIEWS` in production.

## 2. Configure secrets

```sh
cd /srv/northframe
cp deploy/env.production.example .env.production
chmod 600 .env.production
```

Replace hostnames, paths and admin credentials. Generate the password hash on the
server:

```sh
npm run hash-password --workspace @northframe/service
```

Required production values:

```text
NODE_ENV=production
NORTHFRAME_PUBLIC_ORIGIN=https://blog.example.com
NORTHFRAME_ADMIN_ORIGIN=https://admin.example.com
NORTHFRAME_SERVICE_HOST=127.0.0.1
NORTHFRAME_TRUST_PROXY=127.0.0.1
NORTHFRAME_SERVE_ADMIN_STATIC=true
NORTHFRAME_WEB_OUTPUT_ROOT=/srv/northframe/storage/releases/current
```

Production requires HTTPS for both origins and rejects equal hostnames. Never
commit `.env.production`. The publication pipeline refuses to promote when the
web output root is `apps/web/out`, and config validation rejects any output root
that contains the repository, `apps`, or `apps/web` source tree; point it at a
dedicated release directory as above. Before the first publish, seed `current/`
with the existing public export
(`cp -a apps/web/out/. storage/releases/current/`) so the site stays up between
the initial deployment and the first pipeline build.

## 3. Directories and permissions

```sh
sudo mkdir -p /srv/northframe/storage/media /srv/northframe/content/public /srv/northframe/content/drafts
sudo chown -R northframe:northframe /srv/northframe/storage /srv/northframe/content
sudo chmod 700 /srv/northframe/storage /srv/northframe/content
```

`storage/` is runtime state (SQLite, private media, metadata, backups and release
history) and is never copied from Git. `content/public` is the public Markdown
source tree; `content/drafts` and `content/private` hold server-only content.
Both content roots are writable by the service (see `ReadWritePaths` in the
unit), and the drafts root is rejected at startup if it ever points inside the
public content or web output roots. The service creates SQLite/WAL/SHM,
`media-library.json`, backup archives/sidecars and restore-pending files with
owner-only permissions (`0600`), and the unit adds `UMask=0077` as a backstop.

## 4. Caddy

```sh
sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile
sudo sed -i 's/blog.example.com/YOUR_PUBLIC_DOMAIN/g; s/admin.example.com/YOUR_ADMIN_DOMAIN/g' /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy must preserve the original `Host` header (the default) so the service can
apply public/admin isolation. It supplies `X-Forwarded-For` and
`X-Forwarded-Proto`; `NORTHFRAME_TRUST_PROXY` must list Caddy's exact source IP
(`127.0.0.1` for a local Caddy).

## 5. systemd

```sh
sudo cp deploy/northframe.service /etc/systemd/system/northframe.service
sudo systemctl daemon-reload
sudo systemctl enable --now northframe
sudo systemctl status northframe
```

The unit runs the prebuilt service as `northframe` with `ProtectSystem=strict`
and `NoNewPrivileges`, `PrivateTmp` and `UMask=0077`. `ReadWritePaths` grants only
runtime `storage/` and `content/`, plus `apps/web/.next` and `apps/web/out` for
the in-service `next build` publish pipeline; the rest of the checkout (source,
dependencies, `.env.production`) stays read-only. Those two build directories
are generated and ignored by Git; if they do not exist before first start,
create empty directories or rely on the unit's optional `-` path prefixes.

## 6. Verification

```sh
curl -I https://blog.example.com/
curl -I https://admin.example.com/
curl https://blog.example.com/api/v1/health
```

Expected:

- public and admin return 200 over HTTPS
- `/_next/static/**` and admin `assets/**` return
  `cache-control: public, max-age=31536000, immutable`
- HTML returns `max-age=0, must-revalidate`
- admin assets requested on the public hostname return 404
- admin login works, then Editor Lab opens and media upload succeeds
- the public hostname rejects `/api/v1/admin/overview` with 404

Useful checks:

```sh
curl -sI https://blog.example.com/ | grep -i -E 'content-encoding|cache-control'
curl -sI https://admin.example.com/assets/ | head
journalctl -u northframe -n 100
```

## Update and rollback

Initial Alpha uses a single checkout:

```sh
cd /srv/northframe
git fetch && git checkout <tag-or-commit>
npm ci
npm run build
sudo systemctl restart northframe
```

Before deploying, back up:

- `storage/` (SQLite and media)
- `.env.production`
- `content/` if it is hosted on the same machine

When upgrading an existing media root that predates Photo Journal variants,
backfill its 960/1600 px display derivatives once after deploying the new code:

```sh
npm run media:gallery-variants -- /srv/northframe/storage/media
```

New uploads generate these variants automatically; originals remain unchanged.
Use this order: deploy the service, run the backfill, then publish the web export.
Inspect the command's `failed` list and non-zero exit status before proceeding.

For rollback, check out the previous commit, run `npm ci && npm run build`, and
restart. Keep the previous database/media backup; schema migrations are not yet
implemented.

## Current staging deployment (2026-12-05)

- Host: private staging server (Fedora 43, Node 24.15); address omitted
- App: `/srv/northframe` (generic path; deployment may use another data root)
- Process: `systemd --user` unit `northframe-alpha`, enabled with lingering
- Port: `127.0.0.1:4100`
- Public hostname: `alpha.polaristation.fun`
- Admin hostname: `alpha-admin.polaristation.fun`
- Caddy: additive routes inside the existing wildcard block; the previous config
  is backed up outside the repository before editing
- The existing VanBlog block and `caddy.env` were not modified

Verified with Caddy TLS and `curl --resolve`:

- public and admin return HTTP 200 over HTTPS
- admin assets on the public host return 404
- admin APIs on the public host return 404
- login returns `__Host-` Secure cookies; session and overview return 200
- media upload returns WebP and `/media` serves `image/webp` with immutable caching
- desktop split uses Markdown source + preview; switching to single IR preserves
  the document; preview uses the same Northframe prose typography
- browser console is clean after loading the Vditor icon sprite externally
- VanBlog remains HTTP 200 throughout

DNS is provided by private internal static records pointing both staging
hostnames at the staging server:

```text
alpha.polaristation.fun        A <staging-host>
alpha-admin.polaristation.fun  A <staging-host>
```

Normal LAN resolution and HTTPS access were verified without `--resolve`. The
staging admin plaintext credential is not in Git; the generated password is kept
only on the host outside the repository, and the hash is in the host-only
`.env.production` (mode 600). This is staging only; VanBlog remains production
and must not be repointed without a separate approved migration.

Update 2026-12-05: redeployed with versioned drafts (source tarball → server
`npm ci && npm run build` → rsync excluding `.env*`, `storage/`, `content/` and
logs). `NORTHFRAME_DRAFTS_ROOT=/srv/northframe/content/drafts` was
appended to `.env.production` (still mode 600) and the directory was created.
Verified over real DNS/HTTPS: public/admin 200, admin and draft APIs 404 on the
public host, unauthenticated draft API 401 on the admin host, admin HTML
no-store, immutable `_next/static` caching, and VanBlog 200. The authenticated
draft smoke then passed end to end (login, create/save, a second-session 409
with reload, hard line breaks, refresh recovery, DELETE 204, no console
errors); the test draft was removed afterwards.

Update 2026-12-05 (publication): the service now serves a dedicated release root
`storage/releases/current` (seeded from the previous export before the switch).
Two real server-side `next build` runs were triggered from the console and
promoted 142 files each after canary/design scans; rollback swapped the live and
previous releases correctly. Public, admin and VanBlog all remained 200.

Update 2026-12-05 (private articles): `NORTHFRAME_PRIVATE_CONTENT_ROOT` points at
`content/private`; the reader flow was verified over real HTTPS (anonymous 401,
wrong password 401, unlock 303 with an article-scoped cookie, authorized 200
with no-store/noindex). Smoke content was removed afterwards.

Troubleshooting: `alpha*.polaristation.fun` resolves only through private
internal DNS records. If a client uses public DNS, verify with
`curl --resolve alpha.polaristation.fun:443:<staging-host> ...` instead of
changing the service; internal DNS records stay outside this repository.

Update 2026-12-06 (private media): `NORTHFRAME_PRIVATE_MEDIA_ROOT` defaults to
`storage/private-media`. Staging verified article-scoped upload → promote →
grant-only scoped fetch (`image/webp`, no-store) → public `/private-media` 404 →
page URL rewrite, then smoke content removed. A 29-check tunnel verification
(public pages, admin SPA, auth, draft/media/stats/publish APIs, private routes,
security headers, Host isolation) also passed over the private LAN/VPN path to
the staging server.

Update 2026-12-06 (templates): a draft with `template: photo-journal` was
promoted and built through the publish pipeline; the served page carried the
photo-journal layout, and an unknown template was rejected at promotion with
the schema error. Smoke article removed and republished (404).

**Deployment pitfall (important):** rsync exclude patterns are unanchored by
default, so `--exclude="content/"` also excludes `packages/content/` and silently
ships stale workspace sources (the web type check then fails on the server). Use
anchored excludes for runtime data:

```sh
rsync -a --delete \
  --exclude="/.env.production" --exclude="/.env" \
  --exclude="/storage/" --exclude="/content/" --exclude="/logs/" \
  --exclude="*.log" /tmp/release/ /srv/northframe/
```

## Production-test deployment over reverse-proxy tunnel + public Caddy (2026-12-15)

A production-like Northframe instance is deployed on a private host and
published through a public reverse-proxy host without touching VanBlog:

```text
Internet
  → https://northframe.polaristation.fun       ┐
  → https://northframe-admin.polaristation.fun ┘ Public Caddy (TLS)
  → public tunnel endpoint (Host preserved)
  → private tunnel client on the staging server
  → 127.0.0.1:4200 northframe-prod.service
```

- Local source: `/srv/northframe` (deployed from `dev`, with the production
  lockfile and built artifacts); runtime data is separate at `/var/lib/northframe`.
- Runtime data: fresh SQLite database (`content/`, public/private media and
  `site.yaml` copied from the migrated staging content; no staging comments,
  audit events, drafts, backups or release history were copied).
- Services: user units `northframe-prod.service` and tunnel client service
  (both enabled with linger); tunnel client config is mode 600 outside the
  repository and forwards both hostnames with TLS. Host addresses and tunnel
  credentials are intentionally omitted from this document.
- Public DNS: A records for `northframe` and `northframe-admin` point at the
  public reverse-proxy host. Caddy has explicit blocks for both hostnames that
  reverse-proxy to the tunnel listener; the previous config is backed up outside
  the repository before editing.
- Admin credentials: environment hash in `/srv/northframe/.env.production`
  (mode 600); the generated initial password is stored on the server only in a
  mode-600 file outside the repository and is never committed. Rotate from the
  console after handover if desired.
- `package-lock.json` includes platform-specific optional dependencies for both
  Linux and Windows (`sharp`, `rolldown`, `lightningcss`, `esbuild`, Next SWC);
  a fresh Linux `npm ci` installs them without manual extraction. Re-verify a
  Linux `npm ci` after changing the lockfile.
- Verified over public HTTPS: public pages/RSS/sitemap/media 200, admin SPA
  login/overview/account/drafts 200, public host admin APIs 404, admin host
  unauthenticated APIs 401, CSRF rejection 403, private cookies/session behavior,
  Caddy certificate validation, HSTS/CSP/cache headers, tunnel online status, and
  VanBlog/root/cloud/console still HTTP 200. `blog.polaristation.fun` remains
  VanBlog; this test host is **not** the final DNS/Caddy cutover.

## Current deployment limitations

- One host, one SQLite writer, single-flight build (no queue); release promotion
  and rollback are atomic on the same filesystem, with a brief rename window
- No automatic SQLite schema migrations yet
- No zero-downtime restart
- Backups include content/media/database, not the live release directory: after
  restoring a backup and restarting, run a fresh publish build to sync static HTML
- Multi-hop proxy headers must be checked on the actual deployment; do not
  override application CSP/X-Frame-Options/Permissions-Policy in Caddy
- VanBlog is still the production blog; do not cut over DNS without a separate
  owner-approved migration and rollback rehearsal
