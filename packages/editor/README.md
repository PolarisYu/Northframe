# @northframe/editor

A standalone, adapter-driven Markdown editor for publishing systems. It was
designed after studying the Vditor 4 IR/SV architecture and Northframe's
editor pain points, then rebuilt around a **block-aware, lossless Markdown
model** so that other blogs can reuse it with their own Markdown renderer,
templates, upload endpoint and design tokens.

Status: implemented and verified. Northframe's unified article editor (published
articles and server drafts in the 文章 view; the former Editor Lab page was
removed on 2026-12-24) uses this package; the legacy Vditor wrapper and
dependency were removed. Extraction into a standalone repository is an optional
follow-up.

## Why this design

Vditor IR is a contenteditable + Lute pipeline. That works for plain Markdown,
but Northframe hit recurring limits:

- Lute/contenteditable serialization quirks (`<br>`, task-list spacing) and
  custom `:::` directives that Lute cannot represent inline;
- the preview pane was a separate copy of public templates/CSS, so layouts and
  images drifted from the actual published page;
- source + preview split view had no reliable scroll mapping;
- template-specific CSS hacks (`H3` markers, fixed pseudo-elements, container
  queries) fought the contenteditable DOM.

`@northframe/editor` keeps Vditor's useful interaction ideas — instant/source
modes, a formatting toolbar, image upload drop/paste and explicit Markdown
serialization — but moves the source of truth to **source-preserving Markdown
blocks**:

1. **Blocks have exact source offsets** (`document.ts`). Editing a block
   replaces only that slice; unrelated whitespace, CRLF/LF style and untouched
   blocks stay byte-identical. No HTML→Markdown round-trip is required.
2. **Every block is rendered by the host's public renderer** via an
   `EditorAdapter`. There is no second Markdown implementation and no Lute
   dependency. Northframe's adapter uses the same `@northframe/ui/markdown`
   pipeline, sanitizer and public template CSS (`nf-prose-preview` +
   `article-preview.css`) as the published site.
3. **Instant mode is the real rendered template** with anchored blocks. Clicking
   any rendered block replaces it in place with a content-styled inline Markdown
   textarea (no card and no Done/Cancel step): typing immediately emits source,
   blur or clicking another block commits and switches, Enter splits the block
   into a new paragraph, Backspace at the start joins the previous paragraph
   (and removes an empty new paragraph while returning focus to the block that
   immediately precedes it), and Escape reverts the active edit. Custom `:::`
   directives, galleries, callouts, code fences, tables and math are edited as
   complete blocks.
4. **A single preview pipeline covers instant, split preview and read-only
   preview**. Anchored block wrappers (`data-editor-anchor`,
   `data-editor-anchor-start/end`) let the editor map source lines to rendered
   positions.
5. **Anchor-based scroll synchronization** (`scroll-sync.ts`) replaces naive
   percentages. It measures rendered block geometry, keeps template chrome
   visible at line 1, uses content-relative anchor tops so block tops align with
   the preview viewport top in both directions, interpolates within blocks,
   handles block gaps, clamps to real scroll ranges and guards against
   synchronous feedback loops.
6. **Adapters keep it generic.** Nothing in the core imports Northframe's
   content schema, API, CSS or Next.js. A host provides Markdown rendering,
   optional template preview, image upload and localized labels.
7. **Lossless source highlighting** (`highlight.ts`). Source and split views
   render a tokenized overlay under the real textarea (transparent text, shared
   metrics, synced width/scroll) covering headings, emphasis/strong/strike,
   inline and fenced code, links/URLs, quotes, list/task markers, rules and
   `:::` directives. Concatenating tokens returns the exact input, and fenced
   code suppresses inline highlighting.

## Package layout

```text
packages/editor/
├─ src/
│  ├─ types.ts             EditorAdapter, blocks, labels, preview context
│  ├─ document.ts          lossless block scanner + source edit helpers
│  ├─ commands.ts          pure selection-aware Markdown formatting commands
│  ├─ scroll-sync.ts       pure anchor ↔ source line scroll mapping
│  ├─ highlight.ts         lossless Markdown source tokenizer for the overlay
│  ├─ clipboard.ts         clipboard/drag image extraction (items first, files fallback)
│  ├─ labels.ts            default and Northframe-localized strings
│  ├─ react/
│  │  ├─ Editor.tsx        public component and mode/history/upload/sync logic
│  │  ├─ SourceEditor.tsx  line-numbered soft-wrapping source editor with measured line gutter
│  │  ├─ PreviewPane.tsx   anchor wrappers, active block injection
│  │  └─ Toolbar.tsx       formatting, upload, undo/redo, sync, fullscreen
│  ├─ styles.css           namespaced --nfe-* token styles
│  └─ index.ts             public exports
├─ test/                   Node test runner tests (pure core + SSR markup)
└─ README.md
```

## Core API

```ts
import { Editor } from '@northframe/editor'
import '@northframe/editor/styles.css'

<Editor
  value={markdown}
  onChange={setMarkdown}
  adapter={adapter}
  mode="instant"           // 'instant' | 'source' | 'split' | 'preview'
  readOnly={false}
  syncScroll={true}
  onNotice={(message) => showToast(message)}
  fullscreen={fullscreen}
  onToggleFullscreen={toggleFullscreen}
/>
```

### Modes

- `instant`: the public template rendering with clickable anchored blocks;
  clicking a block edits it in place with a content-styled inline textarea (no
  separate confirm step). Enter splits paragraphs, Backspace at the start joins
  the previous paragraph, an emptied new paragraph returns focus to the block
  immediately before it, blur/clicking another block commits and Escape reverts.
- `source`: full-document Markdown source editor with line numbers and soft
  wrapping (`white-space: pre-wrap`); the gutter and split-view scroll mapping
  measure wrapped visual line boxes instead of assuming one line per row.
- `split`: soft-wrapped source editor + anchored template preview with synced
  scrolling; the editor preview omits the article side TOC rail.
- `preview`: full read-only template preview (used for mobile `公开预览` tabs).

`value` accepts LF or CRLF and emits the same line-ending style. External value
changes reset active editing and history.

### Adapter contract

```ts
interface EditorAdapter {
  id: string
  renderMarkdown?: (markdown: string) => ReactNode
  renderBlock?: (block: EditorBlock) => ReactNode
  renderPreview?: (context: PreviewRenderContext) => ReactNode
  uploadImage?: (file: File) => Promise<{ url: string; alt?: string; title?: string }>
  maxImageBytes?: number
  acceptedImageTypes?: string[]
  labels?: Partial<EditorLabels>
  className?: string
  style?: React.CSSProperties
}
```

`renderMarkdown` always receives a complete block (a whole fenced code block,
`:::` directive, list, table, paragraph, etc.). Hosts must keep sanitizing
untrusted Markdown/HTML; the editor does not add an HTML allowlist.

When `renderPreview` is supplied, use `context.renderAnchoredBlocks()` or
`context.renderBlockList()` so scroll synchronization and instant block editing
work. `context.renderBlock(block)` gives the raw rendered block without an
anchor wrapper. If `renderPreview` is omitted, the package renders the anchored
blocks in a plain document.

Example adapter for another blog (with a custom renderer and upload endpoint):

```tsx
const adapter: EditorAdapter = {
  id: 'my-blog',
  labels: { bold: 'Bold', italic: 'Italic', preview: 'Preview' },
  renderMarkdown: (md) => <MySanitizedMarkdown>{md}</MySanitizedMarkdown>,
  renderPreview: (context) => (
    <article className="my-post-template">
      <MySiteHeader />
      <div className="post-body prose">{context.renderAnchoredBlocks()}</div>
      <MySiteFooter />
    </article>
  ),
  uploadImage: async (file) => {
    const form = new FormData()
    form.append('file', file)
    const res = await fetch('/api/media', { method: 'POST', body: form })
    if (!res.ok) throw new Error('Upload failed')
    return res.json() // { url: '/media/...' }
  },
}
```

Hosts that already render a full Markdown document once (server-side or virtual
DOM) can still adopt the package progressively: supply `renderPreview` with the
anchored helpers or start in `source` mode and layer `/preview` later.

### Theming

All base styles are scoped under `.nfe` and use `--nfe-*` custom properties with
neutral fallbacks. Override them on the editor root (`adapter.style`) or in the
host stylesheet:

```css
.my-editor {
  --nfe-surface: #fff;
  --nfe-page: #f7f7f5;
  --nfe-ink: #111;
  --nfe-accent: #0a6cff;
  --nfe-line: #ddd;
  --nfe-mono: 'JetBrains Mono', monospace;
  --nfe-sans: Inter, sans-serif;
}
```

Preview template CSS remains the host's responsibility. The Northframe
reference adapter lives in `apps/admin/src/northframe-editor-preview.tsx` and
`apps/admin/src/northframe-editor-adapter.tsx`.

## Built-in behavior

- Formatting commands: H1–H3, bold, italic, strike, inline code, code fence,
  quote, bullet/ordered/task lists, link, image placeholder, table, divider.
  Shortcuts: `Mod+B`, `Mod+I`, `Mod+K`, `Mod+E`. `Tab` inserts two spaces.
- Instant block editing: click non-interactive rendered content (or the add
  block footer button), edit Markdown inline in a content-styled textarea, and
  keep typing without a confirm step. Blur or clicking another block commits and
  switches; Enter splits a paragraph/heading into a new block, Backspace at the
  start of a paragraph joins it with the previous one, an empty new paragraph
  returns focus to the preceding block, and Escape reverts. Lighter toolbar
  glyphs/icons (14–18px on 38×36px targets) stay readable.
- Inline block editing preserves exact offsets and deletes an emptied block with
  one neighbouring blank separator, avoiding blank-line accumulation.
- Source editor: line-number gutter with measured wrapped-line heights, soft
  wrapping with no horizontal scroll, coalesced undo/redo (100 snapshots),
  click-drag selection formatting.
- Image upload: toolbar picker, paste and drop; validates MIME and size;
  inserts a Markdown image at the active cursor/block; falls back with a notice
  when the adapter has no upload handler.
- Undo/redo, fullscreen callback, sync-scroll toggle, responsive split stacking
  under 720px.
- Accessibility: labelled toolbar buttons, textarea labels, focus outlines,
  keyboard reachable controls.

## Not yet included / next phases

- Move the public article/prose CSS into the shared `@northframe/article-view`
  package as well (the shared template shell components and editor preview
  pipeline are already in place; `apps/web/app/globals.css` and the admin
  `nf-prose-preview` / `article-preview.css` mirrors remain host stylesheets).
- Optional syntax highlighting overlay in source/split mode.
- Drag-to-reorder blocks, multi-block range selection, collaborative editing,
  plugin marketplace and published npm build pipeline.
- Extract `packages/editor` and `packages/article-view` to standalone repositories
  when their APIs are stable; the package exports are already self-contained.
- Vditor source-based internals are intentionally not vendored: the package
  borrows its UX patterns but avoids the contenteditable/Lute pipeline that
  caused the original limitations. See `docs/NORTHFRAME_EDITOR.md` for the
  architectural rationale and migration record.

## Development

```sh
npm run typecheck --workspace @northframe/editor
npm test --workspace @northframe/editor
npm run build --workspace @northframe/admin
```

Tests cover block scanning/offset preservation, unclosed fences/directives,
command wrapping/toggling, bidirectional scroll mapping round-trips, empty
synthetic-block focus fallback, and SSR rendering of source/split/instant/preview
modes including custom template preview helpers.
