# Versioned server drafts

Status: implemented on `dev`. The admin API and the workbench integration have
been verified end-to-end in a real browser. Publishing drafts to the public
site is still not implemented, and VanBlog remains the only production blog.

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

## Workbench integration

- The documents panel lists real server drafts (title, slug, modified date)
  and creates new drafts from a validated slug.
- Opening a draft loads its content and base revision; switching documents is
  blocked while unsaved edits exist (export/save first), so edits are never
  silently discarded. Reset/generate lab actions detach the server association
  so synthetic content can never overwrite a real draft.
- Saving serializes through `serialiseEditor()` (IR DOM or SV source), sends
  `If-Match` with the base revision, and updates the local revision on success.
- A 409 shows a persistent conflict state with a **重新加载** action; Vditor
  re-render input events cannot clear that state accidentally.
- IndexedDB recovery stores the draft slug and base digest alongside the
  content, so a page reload restores both the document and its association.
  After a reload the status bar conservatively reports unsaved changes until
  the next successful save.

## Verification

- Five service tests cover the full lifecycle, create/update/delete conflicts,
  CSRF and admin-host isolation, slug/payload bounds, concurrent-save winners,
  foreign-file exclusion and the custom not-found/error handler contract.
- Real browser (Chromium, loopback test service): login, capability overview,
  draft create/open, byte-identical saves including front matter, task lists
  and hard line breaks in both SV and IR modes, a simulated second-session
  edit producing a 409, reload-to-server-revision, and association recovery
  after a page refresh. No console errors.
- The same smoke passed on staging over real HTTPS (`alpha-admin`), including
  DELETE 204 cleanup; VanBlog stayed untouched.
- During this work the custom Fastify error/not-found handlers were found to
  be inert when registered after `await app.register(...)`; they now register
  before plugins, and a regression test asserts the 404 body shape.

## Not implemented yet

- Publishing drafts (staging build, canary scan, atomic promote, rollback)
- Draft deletion in the workbench UI (the API already exists)
- Revision history, diffs and restore
- Private/password-protected drafts and private media
- Media deletion and reference checking are implemented (`docs/MEDIA.md`); what
  remains is private media, variants, quotas and publish-time media copying
