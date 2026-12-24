# Versioned server drafts

Status: implemented on `dev` / `main` and shipped in `v0.1.0-beta.4`. The
admin API and editor integration (now the 文章 view's unified article editor;
Editor Lab was removed on 2026-12-24) have been verified end-to-end in a real
browser. Publishing a draft through the scanned build/promote/rollback pipeline
is documented in `docs/PUBLISH.md`; promotion to a password-protected private
article is documented in `docs/PRIVATE.md`. Production serves Northframe
`v0.1.0-beta.4`, with the legacy VanBlog instance/data retained for rollback.

## Storage

- Root: `NORTHFRAME_DRAFTS_ROOT`, default `content/drafts` (Git-ignored).
  The default never points at the synthetic `examples/content/drafts` canaries.
- One `<slug>.md` file per draft; slug rules match public articles
  (lowercase letters, digits, hyphens, at most 80 characters).
- Markdown is the only source of truth. Draft front matter may be incomplete;
  the strict Zod metadata schema is enforced later by the publish pipeline,
  not while writing. The list endpoint extracts `title` on a best-effort basis.
- Configuration is rejected at startup when the drafts root lies inside the
  web output root **or inside the public content root**, so drafts can never
  become public build input by misconfiguration.
- Writes reject symlinks/non-regular files, invalid UTF-8 (`�`),
  payloads over 2 MiB and stores over 1000 Markdown files.
- Every write goes to a random temp file followed by an atomic rename;
  temp files are excluded from reads and listings.

## API

All endpoints live under the admin hostname only (404 elsewhere), require a
valid session, send `Cache-Control: no-store`, and mutations additionally
require the session CSRF token plus the global Origin/Fetch-Metadata checks.
Writes are rate-limited to 120 per admin/IP per 10 minutes.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/admin/drafts` | List `{ slug, title, bytes, modifiedAt }`, newest first |
| `GET /api/v1/admin/drafts/:slug` | Read `{ slug, content, digest }` with `ETag: "<sha256>"` |
| `PUT /api/v1/admin/drafts/:slug` | Create or update `{ content }`; returns `{ slug, digest }` + `ETag` |
| `DELETE /api/v1/admin/drafts/:slug` | Delete; requires `If-Match`; returns 204 |

Revision model (no last-write-wins):

- `digest` is the SHA-256 of the exact stored bytes.
- `PUT` **without** `If-Match` means create-only: an existing slug returns 409.
- `PUT` **with** `If-Match: "<digest>"` updates only when the on-disk digest
  matches; otherwise 409. A missing draft is also a 409 with
  `currentDigest: null`.
- Conflicts return `409 { error, currentDigest }` so the client can reload the
  current server revision before deciding how to merge.
- Check-then-write is serialized per slug inside the service process, so two
  concurrent saves with the same base revision produce exactly one winner.

## Editor integration (unified article editor)

The standalone Editor Lab draft workbench was removed on 2026-12-24; drafts and
new articles now live in the 文章 view (see `docs/ADMIN.md`).

- 「新建文章」 asks for a validated slug, creates a starter server draft
  (`putDraft` without `If-Match`) and opens `#/drafts/<slug>`.
- 「草稿」/「全部」 tabs list real server drafts; 全部 mixes them with published
  articles with a 「草稿」 badge. Unpublish moves an article to drafts and offers
  to continue editing it; duplicating an article creates a draft and opens it.
- Saving a draft sends `If-Match` with the base digest and updates the local
  digest on success. Front matter is kept outside the editor body and
  recombined on save so metadata never appears in instant preview blocks.
  Draft saves do not enforce the strict public schema (incomplete metadata is
  allowed); promotion to public/private validates the full public fields first.
- A 409 from `putDraft` shows a persistent conflict state with a
  **放弃本地修改并重新加载** action that clears local recovery and reloads the
  server revision; editor change events cannot clear that state accidentally.
- IndexedDB recovery (`apps/admin/src/editor/recovery.ts`, schema 2) is keyed
  `draft:<slug>` / `post:<slug>` with content, timestamp and base digest, so a
  reload restores the document and its association as unsaved local changes;
  clean loads/saves clear the record. Legacy `northframe-editor-lab` records
  (schema 1) are ignored.
- Draft deletion uses `DELETE /api/v1/admin/drafts/:slug` with `If-Match`
  in both the draft list and draft editor.

## Verification

- Service tests cover the full lifecycle, create/update/delete conflicts,
  CSRF and admin-host isolation, slug/payload bounds, concurrent-save winners,
  foreign-file exclusion and the custom not-found/error handler contract.
- Real browser (Chromium, loopback test service): login, capability overview,
  draft create/open, byte-identical saves including front matter, task lists
  and hard line breaks in both SV and IR modes, a simulated second-session
  edit producing a 409, reload-to-server-revision, and association recovery
  after a page refresh. No console errors.
- The same smoke passed on a staging deployment over real HTTPS, including
  DELETE 204 cleanup; VanBlog stayed untouched.
- During this work the custom Fastify error/not-found handlers were found to
  be inert when registered after `await app.register(...)`; they now register
  before plugins, and a regression test asserts the 404 body shape.

## Not implemented yet

- Draft revision history, diffs and restore (published-article revisions are
  implemented separately in `docs/ADMIN.md`)
- Quotas, per-article attachment lists and publish-time copying of `/media`
  into the static release output (`docs/MEDIA.md`, `docs/PUBLISH.md`)
