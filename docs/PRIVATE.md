# Password-protected private articles

Status: implemented on `dev` / `main` and shipped in `v0.1.0-beta.4`, verified
with service tests, a real browser reader flow, and a real-HTTPS staging run in
a private environment. Private articles never enter the public build.

Publishing this build never touches the legacy VanBlog instance/data: it only
promotes Northframe's own release directory. Production serves Northframe
`v0.1.0-beta.4`, with the legacy VanBlog retained as a rollback target.

## Model

- Private Markdown lives in `NORTHFRAME_PRIVATE_CONTENT_ROOT`
  (default `content/private`) under `posts/<slug>.md`, with
  `visibility: password` and a `passwordHash` in the form
  `scrypt$<base64 salt>$<hex key>` (fixed scrypt N=32768/r=8/p=1).
- The private root is rejected at startup if it lies inside the public content
  root or the web output root, and the public build never reads it.
- Plaintext reader passwords are never stored: only the scrypt hash is written
  into the article front matter.

## Reader flow

```text
GET /private/<slug>/
  ├─ no valid grant → 401 unlock form (no JavaScript, plain HTML form)
  └─ valid grant    → 200 rendered article (no-store, noindex)

POST /private/<slug>/  (form: password)
  ├─ wrong password / unknown article → 401 form / 404
  ├─ rate limited → 429 form
  └─ success → article-scoped grant cookie + 303 redirect
```

- Grants are opaque 256-bit tokens; SQLite stores only their SHA-256 hashes in
  `article_grants` (slug, token hash, password-version digest, expiry).
- Cookie: `nf_grant_<slug>`, **HttpOnly**, **SameSite=Strict**,
  `Path=/private/<slug>` (narrow article scope), `Secure` in production,
  24-hour expiry.
- Each grant is bound to the article's password-version digest. Re-setting the
  password (re-promoting the draft) changes that digest and the service also
  deletes the stored grants, so **rotation revokes access immediately**.
- Rate limits: 20 unlock attempts per IP per 15 minutes, 5 per IP+article per
  15 minutes, and a pinned global budget of 30 attempts per article per 15
  minutes to stop distributed guessing (IP bucket consumed first, so blocked
  addresses cannot create unlimited per-article keys).
- Unlock POSTs require the exact public Origin and pass Fetch-Metadata checks;
  cross-site/same-site form posts are rejected.

## Authoring flow

1. Write and save a server draft as usual (complete front matter required).
2. Workbench **转为私密**: enter the reader password (12–256 characters).
   The service rewrites the front matter to `visibility: password` with a fresh
   scrypt hash and atomically writes `content/private/posts/<slug>.md`.
3. Re-promoting the same slug **rotates the password** and revokes old grants.
4. **Public → private**: if a public post with the same slug exists, its source
   file is removed (`removedPublic: true`). The next publish builds into an
   empty directory, so the stale public page disappears from the live output at
   that point. Publish promptly after making a public article private.

The draft stays in `content/drafts` as the working copy.

## Rendering and isolation

- Authorized private pages are rendered on demand with the **same shared
  Markdown pipeline** as the public site (`@northframe/ui/markdown`,
  `react-dom/server`), including the raw-HTML allowlist sanitizer.
- Pages use inline styles and no scripts; the only external asset is the
  same-origin KaTeX font set for math,
  `Cache-Control: no-store`, `X-Robots-Tag: noindex,nofollow,noarchive`.
- Private titles, slugs, bodies and metadata never enter the public static
  export, RSS, sitemap or search index; the existing canary artifact scan keeps
  guarding this.
- The private reading shell is a lightweight standalone layout. Full visual
  parity with the five design templates is later Phase 3 work (a dedicated
  private static build is the candidate), not a claim made today.

## Private media (article-scoped)

```text
storage/private-media/<ab>/<cd>/<sha256>.webp      ← never under the public root
/private-media/<ab>/<cd>/<digest>.webp             ← logical URL used in Markdown
/private/<slug>/media/<ab>/<cd>/<digest>.webp      ← actual scoped delivery URL
```

- Authoring: private media is uploaded in the console **媒体** view's 私有媒体
  store via `uploadPrivateMedia` / `POST /api/v1/admin/private-media`
  (authenticated + CSRF, same sharp/WebP limits), or directly inside the unified
  article editor: the **图片上传：公开 / 私密** toggle switches the editor
  adapter's upload endpoint, so toolbar picker, drag-and-drop and Ctrl+V pasted
  images (all routed through `EditorAdapter.uploadImage`) write
  `/private-media/...` when 私密 is selected and `/media/...` when 公开. The
  cover upload stays public (covers only accept `/media/...` or HTTPS URLs).
  List and referenced-safe deletion are `GET /api/v1/admin/private-media` and
  `DELETE /api/v1/admin/private-media/:digest` (409 with `private` reference
  locations when a private article still uses the file).
- Delivery: `GET /private/<slug>/media/...` requires **all** of:
  1. a valid grant for exactly `<slug>`,
  2. the rendered article actually loads that resource URL (Markdown/HTML
     `src`, `poster` or `srcset`; plain-text/code mentions do not count),
  3. a regular non-symlink file inside the private media root with the exact
     content-addressed `<ab>/<cd>/<digest>.webp` path.
  Responses are `image/webp`, `Cache-Control: no-store`, `nosniff`,
  `noindex`. Failing any condition returns 401/404, so a grant for one article
  cannot read another article's files, and unreferenced files are not exposed.
- The authorized page renderer rewrites actual resource attributes from
  `/private-media/` to `/private/<slug>/media/`, so the same Markdown never
  leaks an unguarded URL while code/text mentions stay literal.
- Public/media orphan and deletion scans also include private articles and
  normalize Markdown/HTML resource URLs (percent-encoding and entities), so a
  public image referenced only from a private article is not treated as an
  orphan.
- `/private-media/` files are **never** served publicly: there is no public
  route, and `/media` only serves the public media root.

## Limitations (not implemented)

- **Public media is still public.** `/media` files are content-addressed and
  fetchable by anyone with the URL. Use the private media toggle for images
  that belong to a private article; do not put them in `/media`.
- Grant administration UI (list/revoke active grants), and grant expiry other
  than 24 hours.
- Private comments/RSS and any form of private feed.
- The console **媒体** view's 私有媒体 store is the only private media UI; there is
  no separate gallery inside the article editor.

## Verification

- Six service tests for articles: grant issuance and article scoping, wrong
  passwords, no-store/noindex, plaintext-password absence, rotation revoking
  grants, 25-hour expiry, unlock rate limiting (including correct-password
  lockout), shared-renderer XSS sanitization, and public→private source removal.
- Three service tests for private media: grant+reference scoping, cross-article
  grant denial, no public route, unreferenced-file denial, referenced-safe
  deletion (private references), URL rewriting, and admin/CSRF/hostname
  boundaries.
- Real browser flow (loopback): 401 form → wrong-password error → correct
  password → 303 → authorized reading page; console clean.
- Staging deployment: the full reader flow verified over real HTTPS with curl
  (draft create → promote-private → anonymous 401 → wrong password 401 →
  unlock 303 → authorized 200 with no-store/noindex). The private-media flow
  was verified the same way (upload → referenced scoped fetch 200 `image/webp`
  no-store → public `/private-media` 404 → page rewrite). Smoke content was
  removed afterwards. VanBlog stayed 200 throughout.
