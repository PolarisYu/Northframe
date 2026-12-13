# Authoring console

Status: phase A is implemented on `dev` (shell + read-only article inventory).
Phases B–F are designed here and not yet built.

The console is a Vite SPA served only on `NORTHFRAME_ADMIN_ORIGIN`. It talks to the
Fastify service with a session cookie and a per-session CSRF token; every mutation
is admin-host only, rate limited, and audited by the existing auth layer.

## Current capabilities

- Login / logout, session refresh across tabs, credential rotation
- Capability overview, aggregate reading statistics
- Vditor IR editor with browser recovery and Markdown source/preview split
- Versioned server drafts: create, open, save, conflict detection, delete
- Public and private media upload; referenced-safe deletion
- Publish build, status polling and rollback
- **Article inventory (phase A)**: every published post with title, summary,
  category, tags, template, visibility, cover, views and update time; search,
  category filter, sorting, and a link to the live page

## Phase A — shell and inventory (done)

- Persistent left navigation: 文章 / 概览 / Editor Lab / 发布 / 统计, with hash
  routes (`#/posts`) so a refresh keeps the view
- `GET /api/v1/admin/posts`: admin-only, `no-store`, reads the public content root
  on every request so a finished publish is visible without a restart
- Read-only list by design: no editing yet, and the UI says so

## Phase B — article lifecycle

Goal: the console becomes the normal way to edit a published post.

- Row actions: edit, duplicate, unpublish (move to drafts), delete (move to a
  trash folder, never an immediate unlink), pin/unpin
- Metadata panel: title, slug, summary with a character counter, cover picked from
  the media library, template, `top`, visibility
- Save = validated front matter + body, atomic temp-then-rename write, SHA-256
  ETag with `If-Match` (same model as drafts), 409 on conflict
- Every save first snapshots the previous file into
  `content/revisions/<slug>/<ISO timestamp>.md`
- After a save the console offers "发布" and shows the pipeline state inline
- Preview uses the shared rendering pipeline; unlisted posts can be previewed
  from the admin without appearing on the site

Acceptance: editing a post, reloading, and seeing the change on the published
site; a conflict from a second tab produces a 409 with the current digest; a
rollback restores the previous revision byte-for-byte.

## Phase C — media library

- Thumbnail grid using the existing 960 px derivatives (no extra decoding)
- Search, sort, public/private tabs, storage usage per item and in total
- Multi-file and drag-and-drop upload; paste-to-upload in the editor
- Copy URL / Markdown / HTML with the current dimensions
- Editable alt text and caption stored in a sidecar metadata file
- Reference locations, orphan scan, and bulk cleanup of unreferenced files

## Phase D — site settings

Static export means settings are build-time input, not runtime state.

- `content/site.yaml`, validated by Zod, read by the web build
- Admin form groups: identity (name, description, logo, favicon), navigation and
  footer, SEO defaults, social links, accent colour, analytics snippet id, ICP
- Save writes atomically; the console then offers a rebuild
- A diff preview shows what will change on the site before publishing

## Phase E — comments and guestbook

Runtime writes need the service and SQLite; there is no static-only option.

- `comments` table: id, page slug, parent id, author, body, status
  (`pending`/`approved`/`rejected`), created_at, optional site URL
- IP addresses are never stored; a salted hash is used for rate limiting only
- Public `GET /api/v1/comments?page=…` returns approved comments only
- `POST /api/v1/comments` is rate limited, has a honeypot and a minimum
  time-to-submit, and defaults to `pending`
- Admin moderation queue with approve/reject/bulk actions and a blocklist
- A "留言板" page template reuses the same storage with a dedicated page slug
- Bodies render as escaped plain text with safe link handling; no HTML

## Phase F — operations

- Backup/restore of `content/` and `storage/` (media, SQLite) with a checksum
- Release history with one-click rollback (extend the publish panel)
- Audit log of mutations: actor, action, target, timestamp — never the body

## Decisions

| Topic | Decision |
| --- | --- |
| Editing published posts | Edit in place with revision snapshots, not draft-then-promote |
| Comments | Self-hosted in the existing SQLite service, not a third-party widget |
| Category/tag rename | `content/taxonomy.yaml` display aliases by default; a separate dry-run "rewrite" tool for true renames |
| Settings storage | File-based and rebuild-applied, never runtime database reads |
| Deletes | Move to a trash directory; hard delete only from an explicit cleanup action |

## Security requirements

Every mutation keeps the current rules: admin hostname only, session + CSRF,
bounded body sizes, per-action rate limits, atomic writes with symlink guards,
and no secrets or real content in Git. Comments add their own limits and never
persist raw IP addresses. Publishing remains a separate, explicit action that
only ever targets Northframe's own release directory.

## Not in this phase

- Multi-user roles and collaborative editing
- A plugin system or arbitrary admin JavaScript
- Comment email notifications and spam scoring beyond the rules above
- Any change to the VanBlog deployment
