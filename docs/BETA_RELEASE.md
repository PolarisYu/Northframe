# Northframe beta release — v0.1.0-beta.4

> Historical beta release notes. The prepared first stable release is
> documented in `docs/RELEASE_NOTES.md`.

Status: **released as `v0.1.0-beta.4` on 2026-12-20.** Version
`0.1.0-beta.4`; these release notes describe the tag and GitHub prerelease.

## Highlights since v0.1.0-beta.3

### Scheduled backups, retention and restore operations

- **In-process backup scheduler** (`apps/service/src/backup-schedule.ts`):
  production defaults to one automatic backup every 24 hours and keeping the
  newest 7 archives overall. Configure with `NORTHFRAME_BACKUP_SCHEDULE_HOURS`
  (`0` disables) and `NORTHFRAME_BACKUP_RETENTION` (1-100); development/test
  default to disabled unless explicitly enabled. State lives in the backups
  directory, so restarts do not duplicate archives.
- **Safe scheduling guards**: scheduled runs skip while a restore, pending
  restart or manual backup is active, retry after five minutes on failure, and
  record audit `backup.create` with actor `scheduler`.
- **Retention**: `pruneBackups()` keeps the newest N archives plus sidecars and
  never deletes the newest restore point. Manifests now record `trigger`
  (`manual`, `scheduled`, `safety`); `GET /api/v1/admin/backups` returns
  schedule metadata and the console shows the schedule, next estimated run and
  per-archive trigger.
- **Disposable-local restore drill passed (2026-12-20)**: real built service
  over loopback HTTP with synthetic content, public/private media and SQLite
  comment; backup → diverge content/media/private media/comment → restore
  (safety backup, pending DB, 503 write lock) → stop/restart service → pending
  DB applied, data restored, new write accepted.
- **Documentation**: offsite-copy guidance, maintenance-window procedure and
  backup/retention settings are recorded in `docs/DEPLOYMENT.md`,
  `deploy/env.production.example` and `docs/ADMIN.md`.
- Reconciled dependency-advisory and test-coverage documentation (KaTeX
  `GHSA-238p-pmpm-9mq7` via the nested `remark-math` parser dependency; direct
  rendering uses `katex@0.19.1` with `trust: false`).

### Verification

- `npm run typecheck` — pass
- `npm test` — **299/299** pass (root 2, admin 57, service 133, web 92,
  content 15), including scheduled-backup/retention and config validation
  tests.
- `npm run test:production-build` — pass (597 public artifact files, no leaks
  or sourcemaps, design-preview routes excluded).
- Production cutover executed and verified (2026-12-20): the public site and
  admin serve Northframe over HTTPS and `/api/v1/health` reports
  `0.1.0-beta.4`; the legacy VanBlog instance and data remain intact as a
  rollback target during the observation period.

## Not included / known limitations

- **MCP is default-off**: `NORTHFRAME_MCP_ENABLED=false` unless explicitly
  configured with `NORTHFRAME_MCP_TOKEN_PEPPER` and an allowed MCP/admin
  hostname. Comment moderation and stats MCP tools remain optional follow-ups.
- The legacy VanBlog instance and data remain untouched and available for
  rollback during the observation period; decommissioning it requires separate
  owner approval.
- Offsite backup automation/location remains pending owner decision; manual
  download plus encryption guidance is documented in `docs/DEPLOYMENT.md`.
- No zero-downtime deployment or multi-host orchestration yet.
- The dynamic background's narrow/mobile experience remains disabled pending
  separate verification; reduced motion intentionally renders a static frame.
- Private runtime pages use a dedicated lightweight shell rather than full
  template parity; the migrated private article stays offline for now.
- single-administrator authentication only; optional TOTP MFA with recovery
  codes, WebAuthn passkeys, generic OIDC SSO and configurable idle session expiry
  are implemented on `dev`. Multi-user RBAC is not implemented in beta.
  Lightweight guest-author collaboration is planned in `docs/ROADMAP.md` Phase
  4.7, not included in this beta.
- Restoring a backup that includes SQLite requires a service restart; mutations
  are rejected with 503 until then; static output must be republished after a
  restore.
- Real-device Chinese IME/keyboard and sustained typing checks on iOS/Android
  remain follow-up validation for the Northframe Editor on real devices.
- One upstream low-severity advisory remains tracked: KaTeX
  `GHSA-238p-pmpm-9mq7` / `CVE-2026-103923` (prototype-pollution trust bypass,
  fixed in KaTeX 0.18.2). `npm audit --omit=dev` reports it as 3 low entries via
  the nested `remark-math@6.0.0 → micromark-extension-math@3.1.0 →
  katex@0.16.47` parser dependency. Northframe renders math with its own
  `katex@0.19.1` and explicit `trust: false`, and does not import the optional
  HTML extension that loads the nested copy; `npm audit fix` would downgrade
  `remark-math` to 3.0.1 and is intentionally not applied.

## Quick start

```sh
npm ci
npm run dev
```

See `README.md` / `README_EN.md` for screenshots and the feature tour, and
`docs/DEPLOYMENT.md`, `docs/ADMIN.md`, `docs/MEDIA.md`,
`docs/TEMPLATES.md`, `docs/MCP.md`, `docs/DYNAMIC_BACKGROUND.md` and
`docs/ROADMAP.md` for details.
