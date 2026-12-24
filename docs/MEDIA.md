# Media upload and WebP pipeline

Status: authenticated admin upload, the standalone library page, metadata,
orphan scanning, listing and referenced-safe deletion are implemented and tested
on `dev`. Private media uses a separate store and article-scoped grants.

## Endpoint

```text
POST /api/v1/admin/media
Content-Type: multipart/form-data
Field: file
Headers: session cookie + x-csrf-token
```

Response:

```json
{
  "url": "/media/ab/cd/<sha256>.webp",
  "width": 2560,
  "height": 1707,
  "bytes": 182340,
  "originalBytes": 4211900,
  "sourceFormat": "png"
}
```

The endpoint is registered only on the admin hostname by the existing hostname
isolation hook, requires an authenticated session and CSRF, is `no-store`, and is
rate-limited to 30 uploads per admin/IP per 10 minutes.

## Accepted input and limits

- Input formats: JPEG, PNG, WebP, AVIF, static GIF
- AVIF policy: sharp reports AVIF/HEIC as `heif`; only `compression: av1` with
  `image/avif` media type is accepted. HEIC/HEVC and multi-image HEIF are
  rejected. GIF/WebP animation is rejected rather than silently dropping frames.
- Maximum upload: 12 MiB
- Maximum input pixels: 40 MP (checked explicitly against decoded dimensions)
- Long edge: capped at 2560 px, never enlarged
- EXIF orientation is applied, metadata is not copied to the output
- Output: WebP quality 82, effort 4
- Gallery display derivatives: 960 px and 1600 px long-edge WebP at quality 72,
  effort 6, generated from the processed original without enlargement

`sharp` performs decode, rotate, resize and encode in-process. It is a native
dependency; npm installs the platform binary. The server never trusts the client
MIME type or filename: the actual image is decoded and validated by sharp.

## Storage

- Default root: `storage/media` (`NORTHFRAME_MEDIA_ROOT` overrides it)
- Layout: `<root>/ab/cd/<sha256>.webp`
- Filename is the SHA-256 of the encoded WebP, so duplicate uploads deduplicate
- Writes go to a random temp file then rename; concurrent duplicates reuse the
  existing file
- Media root must stay outside the static web output root
- Directories are checked with `realpath` so a symlinked directory cannot escape
  the media root
- Files are written with `0644`, directories `0755`
- Uploads are runtime data under ignored `storage/`; never commit them

## Serving

The service serves the media root at `/media/` with:

```text
cache-control: public, max-age=31536000, immutable
x-content-type-options: nosniff
```

Media is public by design and is intended to be served from the same public
origin as the site. In development Vite proxies `/media` to the service on 4100.
Production must serve `/media` from the public origin; the static export itself
does not copy the media tree yet.

## Library page, metadata and orphan scan

The console **媒体** page manages both stores:

- `GET /api/v1/admin/media/library?store=public|private` returns
  `{ store, totalBytes, items: [{ url, preview, bytes, modifiedAt, alt, caption }] }`.
  Public entries include migrated files outside the content-addressed layout
  (including large underived originals, which are listed with their own URL as
  preview so nothing silently disappears); generated `.gallery-*.webp` siblings
  are not listed as separate items.
- `GET …/library/info?url=…` adds `width`, `height`, and every Markdown file that
  references the URL. Dimensions are read lazily through sharp (buffer input, so
  no file handle is held on Windows).
- `PUT …/library/metadata` stores alt text (300 chars) and caption (1000 chars).
  The sidecar is `storage/media-library.json`, deliberately outside the served
  media root; writes are serialised and atomic.
- `GET …/library/usage` scans public articles, drafts, private content and
  `content/site.yaml` (logo, favicon, social image) and returns referenced
  locations plus the orphan list. References are parsed from Markdown/HTML
  resource URLs, `cover` front matter and YAML settings strings, normalized for
  percent-encoding/HTML entities (a private article referencing a public image
  protects it from public cleanup). The private store scan covers private
  articles and the same normalization rules.
- `POST …/library/delete` accepts 1–200 URLs, re-checks references, deletes the
  original plus gallery derivatives, and removes empty CAS directories. Files that
  are still referenced are returned as skipped with their locations.
- Private thumbnails use `GET /api/v1/admin/private-media/:digest/file`, which
  requires an authenticated admin session; the public site still serves private
  media only through `/private/<slug>/media/...` with an article grant.

An orphan is only a candidate for cleanup; the UI requires confirmation before
deleting all unreferenced files in the current store.

## Photo Journal display variants

Photo Journal images use `srcSet` with 960 px and 1600 px long-edge variants.
Both grid and stack use the same `sizes` rule so a mode switch does not select a
new resource. This avoids repeatedly decoding 2560 px originals for a 620 px
display; article images and the zoom lightbox still use the original file.
Variants sit beside the original as `<name>.gallery-960.webp` and
`<name>.gallery-1600.webp`, use the same immutable public `/media` cache policy,
and are removed together with the original.

New uploads generate both variants automatically (including originals whose
long edge is below 960 px), and existing variant files are not re-encoded on
duplicate uploads. If a variant is missing or fails to load, Photo Journal
falls back to the original URL for the rest of the page session. Backfill an
existing media root once with:

```sh
npm run media:gallery-variants -- /absolute/path/to/storage/media
```

The backfill skips existing variants and symbolic links, decodes through sharp,
and writes each variant through a same-directory temporary file plus atomic
rename. Original files are never rewritten. `--force` re-encodes existing
variants (used after changing derivative encoder settings); for example
`npm run media:gallery-variants -- /absolute/path/to/storage/media --force`.
A corrupt source is reported in the final `failed` list without stopping other
files; the command then exits non-zero so deployment automation must inspect the
report. Deploy the service first, backfill media second, and publish the web
export last.

## Editor integration

The unified article editor (`@northframe/editor` + `EditorAdapter` in
`apps/admin/src/northframe-editor-adapter.tsx`) uses the authenticated pipeline:

1. validates each type/size on the client as a fast fail
2. uploads through the authenticated API with the session CSRF token
3. restores the last editor selection and inserts
   `![name](/media/...webp)` (or `/private-media/...` when the editor's
   图片上传 toggle is set to 私密)
4. refuses to insert inside code, math or raw-HTML source blocks; in that case it
   appends at the end of the document
5. reports the compressed size and saving percentage in the editor notice

Toolbar picker, drag-and-drop and Ctrl+V pasted images all go through
`EditorAdapter.uploadImage`; `packages/editor/src/clipboard.ts` reads clipboard
`items` first (screenshots) and falls back to `files` (drag/drop). The editor
also accepts paste while no input inside it is focused (e.g. instant-mode
preview), appending the uploaded image block.

## Listing and deletion

- `GET /api/v1/admin/media` lists `{ digest, url, bytes, modifiedAt }`, newest
  first (admin session, no-store).
- `DELETE /api/v1/admin/media/:digest` requires session + CSRF and shares the
  upload rate limit. It scans every Markdown file under the public content root,
  drafts root and private content root for normalized `/media/<ab>/<cd>/<digest>.webp`
  resource URLs:
  - any reference → `409 { error, references: [{ store, file }] }`, nothing is
    deleted
  - otherwise the file is unlinked and the now-empty `cd`/`ab` directories are
    removed (never recursively)
- Deletion validates the digest format, rejects symlinks and non-regular files,
  and returns 404 for unknown files.
- The console **媒体** view owns the media library (public/private stores, upload,
  metadata, orphan cleanup and two-step referenced-safe deletion); a 409 shows the
  exact referencing drafts/articles. The current unsaved editor buffer is not
  part of the reference scan. The former Editor Lab workbench media drawer was
  removed with Editor Lab on 2026-12-24.

## Not implemented yet

- HEIC/HEVC upload support (AVIF is converted to WebP; gallery variants 960/1600 WebP are implemented)
- Copying media into the static release output during publish
- Quotas, per-article attachment lists, and a scheduled orphan sweep
