# Media upload and WebP pipeline

Status: authenticated admin upload, listing and referenced-safe deletion are
implemented and tested on `dev`. Publishing and private media remain disabled.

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
- Animated GIF/WebP: rejected rather than silently dropping frames
- Maximum upload: 12 MiB
- Maximum input pixels: 40 MP
- Long edge: capped at 2560 px, never enlarged
- EXIF orientation is applied, metadata is not copied to the output
- Output: WebP quality 82, effort 4
- Gallery display derivatives: 960 px and 1600 px long-edge WebP, generated from
  the processed original without enlargement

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
rename. Original files are never rewritten. A corrupt source is reported in the
final `failed` list without stopping other files; the command then exits non-zero
so deployment automation must inspect the report. Deploy the service first,
backfill media second, and publish the web export last.

## Editor integration

Vditor's custom upload handler now:

1. validates type/size on the client as a fast fail
2. uploads through the authenticated API with the session CSRF token
3. restores the last editor selection and inserts
   `![name](/media/...webp)`
4. refuses to insert inside code, math or raw-HTML source blocks; in that case it
   appends at the end of the document
5. reports the compressed size and saving percentage in the workbench notice

The upload button remains the existing Vditor toolbar control, styled by
Northframe tokens.

## Listing and deletion

- `GET /api/v1/admin/media` lists `{ digest, url, bytes, modifiedAt }`, newest
  first (admin session, no-store).
- `DELETE /api/v1/admin/media/:digest` requires session + CSRF and shares the
  upload rate limit. It scans every Markdown file under the public content root
  and the drafts root for `<digest>.webp`:
  - any reference → `409 { error, references: [{ store, file }] }`, nothing is
    deleted
  - otherwise the file is unlinked and the now-empty `cd`/`ab` directories are
    removed (never recursively)
- Deletion validates the digest format, rejects symlinks and non-regular files,
  and returns 404 for unknown files.
- The workbench **媒体** panel lists stored files and deletes through a two-step
  inline confirmation; a 409 shows the exact referencing drafts/articles. The
  current unsaved editor buffer is not part of the reference scan.

## Not implemented yet

- Private media and article-scoped access
- AVIF fallback (960/1600 WebP gallery variants are implemented)
- Copying media into the static release output during publish
- Quotas, per-article attachment lists, and migration of VanBlog media
