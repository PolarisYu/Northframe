# Publication pipeline

Status: implemented on `dev` / `main` and shipped in `v0.1.0-beta.4`, verified
end-to-end with real Next.js builds in a browser-driven environment. Publication
only ever touches Northframe's own release directory; it never modifies DNS or
the legacy VanBlog instance/data. Production serves Northframe
`v0.1.0-beta.4`, with the legacy VanBlog retained for rollback.

## Flow

```text
draft (content/drafts/<slug>.md)
  │  POST /api/v1/admin/drafts/:slug/promote   (strict public schema required)
  ▼
public content store (<public root>/posts/<slug>.md)
  │  POST /api/v1/admin/publish/build          (202, single-flight)
  ▼
next build → RSC normalization → precompress → copy to staging-<id>
  │  check-public-build.mjs + check-production-design-exclusion.mjs
  │  output file/byte limits
  ▼
atomic promote to the live release directory (previous release preserved)
  │  POST /api/v1/admin/publish/rollback       (optional)
  ▼
previous release restored by swapping the two directories
```

## Endpoints

All under the admin hostname, session required, mutations require CSRF and pass
the global Origin/Fetch-Metadata checks; responses are no-store.

| Endpoint | Behaviour |
| --- | --- |
| `POST /api/v1/admin/drafts/:slug/promote` | Validate the draft with the full public Zod schema (dates, slug/filename parity included), then atomically copy it into `<public root>/posts/`. Incomplete metadata returns 400 with the reason. The draft remains as the working copy. If a public article with the same slug already exists, the request must send `If-Match` with its current digest (otherwise 409 + `currentDigest`); a successful overwrite first snapshots the previous bytes into the article revision store. |
| `GET /api/v1/admin/publish/status` | `{ state, current, previous, startedAt, lastError, logTail }` |
| `POST /api/v1/admin/publish/build` | Start a background build (202). A build or rollback while another build/rollback is running returns 409. Rate limit: 6 builds per admin/IP per 10 minutes. |
| `POST /api/v1/admin/publish/rollback` | Swap live and previous (or a `releaseId` from history); 400 when no previous release exists. Shares the build single-flight lock and is rate-limited to 6 attempts per admin/IP per 10 minutes. |

## Build safety

- **Fixed executables/arguments only**: `process.execPath` with the pinned Next.js
  CLI and the two repository scripts. No shell, and no title/slug/front-matter
  string ever becomes a command argument.
- The child environment is a fixed allowlist (PATH/SYSTEMROOT, NODE_ENV, public
  content root, public origin) — service credentials are not inherited.
- Builds and rollbacks share one single-flight operation guard; concurrent
  calls return 409 and a failed rollback returns to a retryable failed/idle
  state without leaving the service stuck. Each build step has a timeout
  (default 5 minutes) with a process-tree kill on Windows and a detached
  process-group SIGKILL on Linux so Next.js workers are not orphaned.
- Output is measured: >5000 files or >512 MiB rejects the release; symlinks in
  the output are rejected.
- The same canary/design-exclusion scripts used by `npm run test:production-build`
  run against the staging directory before promotion. The canary scan combines
  the built-in example sentinels with titles, summaries, password hashes,
  private-media URLs and long body lines read from the configured drafts and
  private roots (drafts whose slug already has a public post are skipped because
  they are intentional working copies). Any failure discards staging and keeps
  the current release live.
- Build logs are kept in a bounded in-memory tail (200 lines) and exposed through
  the status endpoint and the console panel.

## Release directories

`NORTHFRAME_WEB_OUTPUT_ROOT` **must be a dedicated release directory**, never
`apps/web/out` (the build source output) and never the repository/apps source
tree (config validation and promotion reject ancestors of the repository or
`apps/web`). Layout, using `<live>` as the configured output root:

```text
<dirname(live)>/
  <live>/            ← served by Fastify (preCompressed, immutable hashed assets)
  previous/          ← rollback target
  staging-<id>/      ← build scratch, removed on failure
  release.json       ← current/previous manifest, written atomically
```

Promotion is `rename(live → previous)` + `rename(staging → live)` on the same
filesystem, with a best-effort restore if the second rename fails. There is a
brief rename window, consistent with the documented single-host "no zero-downtime"
limitation.

The public static host is now registered even when the release root is empty,
so the **first** publish becomes reachable without a service restart.

## Console integration

- The overview page contains a 站点发布 panel: current/previous releases, build
  state polling, log tail, two-step rollback confirmation.
- The unified article editor's draft mode has 转为公开 for the current saved
  draft (two-step confirmation, conflict digest overwrite); new articles are
  created as server drafts and promotion validates the complete public schema
  before copying to the public content root.

## Verification

- Service tests cover promotion+scan+atomic promote, single-flight 409,
  failure preserving the live release, canary/design rejection, rollback swaps,
  release-history rollback, auth/CSRF/hostname boundaries and the source-output
  refusal. Drafts tests cover promote schema validation, byte-identical copies
  into a temporary public store, and private promotion boundaries.
- Real end-to-end run (Chromium + loopback service): a genuine `next build`
  promoted 142 files; a new draft was promoted and republished (152 files) and
  `/post/<slug>/` returned 200; rollback restored the previous release and the
  article returned 404 again. No console errors.
- Staging deployment: two real server-side builds promoted 142 files each,
  and a console-driven rollback swapped the releases correctly. VanBlog stayed
  untouched throughout.

## Not implemented yet

- A separate console review/approval step between staging and promotion
  (automatic after scans in the admin flow; MCP publish/rollback requests do
  require explicit human approval before execution)
- Per-release deletion/pruning controls (manifest keeps up to four history
  entries; automatic retention is not exposed as a console action)
- Scheduled/automatic builds and remote build workers
- Copying `/media` into the static release output (media stays on the service origin)
