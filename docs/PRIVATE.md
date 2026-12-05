# Password-protected private articles

Status: implemented on `dev` and verified with service tests plus a real
browser reader flow. Private articles never enter the public build; VanBlog is
untouched. **Private media (attachment-level protection) is not implemented yet**
— see the limitations section before putting sensitive images in an article.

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
- Rate limits: 20 unlock attempts per IP per 15 minutes and 5 per
  IP+article per 15 minutes (IP bucket consumed first, so blocked addresses
  cannot create unlimited per-article keys).
- Unlock POSTs pass the global Origin/Fetch-Metadata checks; cross-site form
  posts are rejected.

## Authoring flow

1. Write and save a server draft as usual (complete front matter required).
2. Workbench **转为私密**: enter the reader password (8–256 characters).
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
- Pages are self-contained (inline styles, no scripts, no external assets),
  `Cache-Control: no-store`, `X-Robots-Tag: noindex,nofollow,noarchive`.
- Private titles, slugs, bodies and metadata never enter the public static
  export, RSS, sitemap or search index; the existing canary artifact scan keeps
  guarding this.
- The private reading shell is a lightweight standalone layout. Full visual
  parity with the five design templates is later Phase 3 work (a dedicated
  private static build is the candidate), not a claim made today.

## Limitations (not implemented)

- **Private media.** `/media` files are public by design and content-addressed;
  anyone with the URL can fetch them. Do not treat images embedded in a private
  article as confidential until article-scoped media delivery exists.
- Grant administration UI (list/revoke active grants), and grant expiry other
  than 24 hours.
- Private comments/RSS and any form of private feed.

## Verification

- Six service tests: grant issuance and article scoping, wrong passwords,
  no-store/noindex, plaintext-password absence, rotation revoking grants,
  25-hour expiry, unlock rate limiting (including correct-password lockout),
  shared-renderer XSS sanitization, and public→private source removal.
- Real browser flow (loopback): 401 form → wrong-password error → correct
  password → 303 → authorized reading page; console clean.
- Staging (`alpha`): the full reader flow verified over real HTTPS with curl
  (draft create → promote-private → anonymous 401 → wrong password 401 →
  unlock 303 → authorized 200 with no-store/noindex); the smoke draft and
  private file were removed afterwards. VanBlog stayed 200 throughout.
