# Production deployment

Status: single-host production deployment for Northframe (currently serving
`v0.1.0-beta.4`; the prepared `v0.1.0` stable release awaits final owner
approval and cutover). The service hosts the public export and the admin SPA on two
separate hostnames. Caddy terminates TLS and forwards requests to the loopback
service. This is a single-host deployment, not a zero-downtime release system.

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
- `apps/admin/dist` — admin SPA with `.br`/`.gz` siblings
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
the first service start and the first pipeline build.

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

## Backups, retention and offsite copies

Backups are created by the service as streamed `.tar.gz` archives containing
`content/` (public, drafts and private), `storage/media/`,
`storage/private-media/`, `storage/media-library.json` and a SQLite
`VACUUM INTO` snapshot, with a sidecar JSON manifest holding file counts, sizes
and SHA-256. Archives and sidecars are written with mode `0600` under
`storage/backups/` (directory `0700`).

- **Scheduled backups**: production defaults to one automatic backup every 24
  hours (`NORTHFRAME_BACKUP_SCHEDULE_HOURS=24`) and keeping the newest 7
  archives (`NORTHFRAME_BACKUP_RETENTION=7`). Development/test default to
  disabled unless the hours variable is set; `0` disables scheduling in any
  environment. The scheduler checks whether the newest backup is older than the
  interval (state is the backups directory, so restarts do not duplicate
  archives), skips runs while a restore, pending restart or manual backup is in
  progress, and retries after five minutes on failure. Scheduled creations are
  recorded in the audit log with actor `scheduler` and action `backup.create`.
- **Retention**: after each scheduled backup, archives older than the newest
  `NORTHFRAME_BACKUP_RETENTION` are deleted with their sidecars. Manual and
  pre-restore safety backups count toward the same newest-N window; the newest
  archive is never deleted. The admin API/console show the schedule, next
  estimated run and each archive's trigger (`manual`, `scheduled`, `safety`).
- **Offsite copy guidance**: keep copies outside the service host as well, for
  example by downloading archives from the console (or
  `GET /api/v1/admin/backups/:id/download`) to a separate encrypted volume or
  object store under a different account. Copy the matching `<id>.json`
  sidecar too if you may restore from that copy, since restore requires both
  files in `storage/backups/`. A repository helper verifies the newest archive
  SHA-256, copies both `.tar.gz` and `.json` atomically to a mounted encrypted
  offsite directory, re-verifies the destination hash, and optionally prunes
  older remote copies with `--keep`:
  ```sh
  npm run backup:offsite -- --backups storage/backups \
    --dest /mnt/offsite/northframe --latest 1 --keep 7
  ```
  Mount an encrypted remote (for example via rclone/S3/FUSE) or schedule this
  after the service backup window (for example a systemd user timer). Keep
  remote credentials in the host secret store and never in Git. Archives contain
  private content, private media and the database snapshot, so store them
  encrypted at rest (encrypted disk or `age`/`gpg`), restrict access, and do not
  publish them. Verify a copy with `POST /api/v1/admin/backups/:id/verify` or
  `sha256sum` against the manifest, rotate offsite copies on a schedule, and run
  a restore drill on a disposable host periodically.
- **Maintenance window**: restore is not zero-downtime. Mutations are rejected
  with `503` while a restore runs and remain rejected after the swap until the
  service restarts and applies `storage/northframe.db.restore-pending`
  (`Retry-After` is returned). Choose a window with no publish build or
  rollback running, expect content/media to swap immediately and the database
  snapshot to take effect only after the restart, then run a fresh publish
  build to resync static output. If the archive came from offsite storage,
  place both `<id>.tar.gz` and `<id>.json` under `storage/backups/` with
  owner-only permissions before restoring. Record each drill's result in the
  owner's private operational notes outside this repository.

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
- admin login works, then the 文章 view opens, a draft/article editor opens and media upload succeeds
- the public hostname rejects `/api/v1/admin/overview` with 404

Useful checks:

```sh
curl -sI https://blog.example.com/ | grep -i -E 'content-encoding|cache-control'
curl -sI https://admin.example.com/assets/ | head
journalctl -u northframe -n 100
```

## Update and rollback

This single-host deployment uses a single checkout:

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

## Current deployment limitations

- One host, one SQLite writer, single-flight build (no queue); release promotion
  and rollback are atomic on the same filesystem, with a brief rename window
- No automatic SQLite schema migrations yet
- No zero-downtime restart
- Backups include content/media/database, not the live release directory: after
  restoring a backup and restarting, run a fresh publish build to sync static HTML
- Multi-hop proxy headers must be checked on the actual deployment; do not
  override application CSP/X-Frame-Options/Permissions-Policy in Caddy
- Do not modify, migrate, or decommission existing legacy services or their data
  without explicit owner approval and a rollback plan
