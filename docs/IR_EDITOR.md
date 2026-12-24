# Northframe Editor and instant rendering

Status: implemented on `feature/northframe-editor` for both the published-article
editor and the Editor Lab draft workbench. The legacy Vditor 4.0.1 wrapper,
Lute serialization layer, self-hosted vendor assets and Cherry/CodeMirror
evaluations have been removed.

See `docs/NORTHFRAME_EDITOR.md` and `packages/editor/README.md` for the full
architecture, adapter API and migration notes. This document summarizes current
editor behavior and verification expectations.

## Design

- **Standalone package**: `@northframe/editor` (`packages/editor`) has no
  Northframe business imports. Hosts supply an `EditorAdapter` for Markdown
  rendering, optional template preview, image upload and localized labels.
- **Block-aware, lossless Markdown**: `document.ts` scans headings, paragraphs,
  fenced code, `:::` directives, lists, quotes, tables, display math, rules and
  Setext headings with exact source offsets. Editing replaces only the active
  block slice, preserving untouched bytes and CRLF/LF style. No HTML→Markdown
  round-trip is involved.
- **Unified preview pipeline**: `@northframe/article-view` renders the five
  article template shells for both the public site and the editor preview.
  Northframe's adapter uses the shared `@northframe/ui/markdown` sanitized
  renderer and the `nf-prose-preview` / `article-preview.css` public style
  mirrors. Preview breakpoints match the public site's 960px viewport media
  query (no pane-width container queries); images keep their natural aspect
  ratio with a low-specificity `max-width: 100%; height: auto` guard.
- **Four modes**: `instant`, `source`, `split` and read-only `preview`.
  `editor-layout.ts` chooses desktop split vs single-column per device and
  stores the auto/manual preference under `nf-editor-layout`.

## Instant mode

- Renders the actual selected public template (`data-template`) with every block
  wrapped in a stable scroll anchor (`data-editor-anchor`,
  `data-editor-anchor-start/end`).
- Clicking non-interactive rendered content replaces that block in place with a
  content-styled inline Markdown textarea (no card, live duplicate preview or
  Done/Cancel buttons). Typing immediately updates the editor value; blur or
  clicking another block commits and switches, Enter splits a paragraph/heading
  into an immediately focused new block, Backspace at the start of a paragraph
  joins it back into the previous paragraph, and Escape reverts. The footer adds
  a new empty block. IME composition events are ignored by editor shortcuts.
- Custom `:::` directives and image captions are edited as complete blocks.
  `:::gallery` images and the following italic caption line render through the
  public renderer exactly as published.
- Images can be picked, pasted or dropped; the adapter uploads through the
  authenticated admin media endpoint and inserts Markdown at the active cursor.
- Toolbar: H1–H3, bold, italic, strike, inline code, code fence, quote,
  bullet/ordered/task list, link, image, table, divider, undo/redo, fullscreen
  callback and split sync toggle. Shortcuts: `Mod+B/I/K/E`; Tab inserts spaces.

## Source and split modes

- Source mode uses a soft-wrapping (`pre-wrap`) textarea with a synced line
  number gutter whose rows match measured wrapped visual lines, no horizontal
  scrolling, and coalesced undo/redo history (100 snapshots).
- Split mode shows source left and the anchored public-template preview right;
  the editor preview omits the article side TOC rail so content keeps full width.
  Scroll sync maps measured wrapped source line boxes to rendered block geometry
  and back (block interpolation, template header baseline, block gaps, clamping
  and programmatic feedback locks). `scroll-sync.ts` pure mapping is unit-tested.
- Mobile single-column offers the existing `编辑 / 公开预览` tab switch; the
  preview tab is read-only and hides the toolbar.

## Workspaces

- **Published articles**: `apps/admin/src/article-editor.tsx` keeps metadata
  form, gzip save path, ETag conflict detection, revision snapshots/restore,
  unpublish and trash. The editor adapter/preview live in
  `apps/admin/src/northframe-editor-adapter.tsx` and
  `northframe-editor-preview.tsx`.
- **Editor Lab**: `apps/admin/src/editor/northframe-workbench.tsx` uses the same
  editor for local synthetic documents and server drafts. It keeps draft
  create/open/save with `If-Match` conflict state, public/private promotion,
  media list/delete with reference errors, template front-matter switching,
  public/private upload routing, IndexedDB recovery with draft association,
  auto/manual layout and shell fullscreen. Front matter stays outside the editor
  body and is recombined on change/save, so metadata never appears in instant
  preview blocks.

## Safety and fidelity

- Host adapter Markdown rendering still uses `@northframe/ui/markdown` with
  `rehype-sanitize`, raw HTML allowlist and KaTeX/Mermaid policy. The editor is
  not an HTML or MDX execution surface.
- Source-block offsets preserve hard line breaks, task-list spacing, tables,
  front matter separation, CRLF/LF and untouched blocks exactly.
- `img-src 'self' data: blob:` admin CSP remains; remote image sources are not
  rendered by the shared sanitizer. Uploads still pass through sharp/WebP,
  content-addressed storage and authenticated CSRF-protected endpoints.
- Real-device iOS/Android Chinese IME composition/keyboard/sustained typing
  remains follow-up validation; desktop/mobile Chrome CDP tests cover layout,
  editing, scroll sync, image aspect ratios, saving, upload and recovery paths.

## Verification baseline

- `npm run typecheck`
- `npm test` (root, admin, service, web, content, editor)
- `npm run test:production-build`
- `node packages/editor` tests cover block scanning/offsets, commands, scroll
  mapping and SSR modes; browser checks exercise published-article editing and
  Editor Lab at desktop and 390×844 mobile sizes.
