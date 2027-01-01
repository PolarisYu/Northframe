# Northframe Editor and instant rendering

Status: implemented for the unified article editor (published articles and
server drafts) in `apps/admin/src/article-editor.tsx`. The legacy Vditor 4.0.1
wrapper, Lute serialization layer, self-hosted vendor assets, Cherry/CodeMirror
evaluations and the former standalone Editor Lab shell have been removed; draft
editing and new-article creation now live under the 文章 view.

See `docs/NORTHFRAME_EDITOR.md` and `packages/editor/README.md` for the full
architecture, adapter API and migration notes. This document summarizes current
editor behavior and verification expectations.

## Design

- **Standalone package**: `@northframe/editor` is maintained in the standalone repository `PolarisYu/Northframe-Editor` (<https://github.com/PolarisYu/Northframe-Editor>) and linked into Northframe at `packages/editor` as a git submodule. It has no Northframe business imports. Hosts supply an `EditorAdapter` for Markdown rendering, optional template preview, image upload and localized labels.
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
  joins it back into the previous paragraph (an emptied new paragraph returns
  focus to the block immediately before it), and Escape reverts. The footer adds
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
  scrolling, and coalesced undo/redo history (100 snapshots). A lossless
  Markdown highlighter (`highlight.ts`) renders an aria-hidden `<pre>` overlay
  beneath the transparent-text textarea (same font/padding/wrapping metrics,
  width synced to the textarea client width and vertical scroll via transform);
  tokenizing never changes a single source character (round-trip unit-tested).
- Split mode shows source left and the anchored public-template preview right;
  the editor preview omits the article side TOC rail so content keeps full width.
  Scroll sync maps measured wrapped source line boxes to rendered block geometry
  and back (block interpolation, template header baseline, block gaps, clamping
  and programmatic feedback locks). `scroll-sync.ts` pure mapping is unit-tested.
- Mobile single-column offers the existing `编辑 / 公开预览` tab switch; the
  preview tab is read-only and hides the toolbar.

## Workspaces

- **Published articles and drafts**: `apps/admin/src/article-editor.tsx` is the
  single editor shell for both modes. Published articles keep the metadata
  form, gzip save path, ETag conflict detection, revision snapshots/restore,
  unpublish and trash. Drafts keep save via `putDraft`/`If-Match` conflict
  state, public/private promotion (with full-field validation), draft deletion,
  template front-matter switching and IndexedDB recovery keyed per document
  (`post:<slug>` / `draft:<slug>`). Draft saves skip the strict public-field
  validation so incomplete metadata can be saved before promotion. The editor
  adapter/preview live in `apps/admin/src/northframe-editor-adapter.tsx` and
  `northframe-editor-preview.tsx`; the 文章 list/new-article/duplicate/unpublish
  entry points live in `apps/admin/src/posts-panel.tsx`. Front matter stays
  outside the editor body and is recombined on change/save, so metadata never
  appears in instant preview blocks.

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
  mapping and SSR modes; browser checks exercise published-article and draft
  editing in the unified article editor at desktop and 390×844 mobile sizes.
