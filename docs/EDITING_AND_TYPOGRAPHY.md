# Editing and typography requirements

Northframe targets sustained long-form writing on desktop and mobile, and
reliable technical publishing. A textarea with a preview is not considered an
acceptable authoring experience.

## Editor architecture

Use `@northframe/editor` (`packages/editor`) with Markdown as the only canonical
article representation. The core is a block-aware, source-preserving model: a
block edit replaces only that block's exact source offsets and never round-trips
through a rich-text object model or executes MDX. Hosts provide sanitized
Markdown rendering, template preview, upload and theme through `EditorAdapter`;
the Northframe reference adapter lives in `apps/admin/src/northframe-editor-adapter.tsx`.
The exact source survives editing, formatting and save unchanged except for
intended edits.

### Responsive interaction

- Desktop: source + public-template preview split, instant block editing,
  optional preview/info panel and shell fullscreen.
- Mobile: instant block editing with explicit `编辑 / 公开预览` tab; no forced
  split view; the toolbar scrolls horizontally. Compact single-column editing
  grows with the document so vertical swipes inside the editor scroll the page
  (no nested preview scroll trap or `overscroll-behavior: contain`). Desktop
  split fills the available width; only its two desktop panes scroll
  independently.
- Preferred interaction: click any rendered block to edit its Markdown inline in
  place (no confirm step): typing updates source immediately, Enter splits into
  a new block, Backspace at the start joins the previous paragraph (an empty new
  paragraph returns focus to the preceding block), blur/clicking another block
  commits and Escape reverts. This replaces the earlier
  contenteditable/Lute IR approach, which could not inline-render `:::`
  directives or guarantee lossless serialization.
- A readable toolbar (14–18px glyphs/icons on 38×36px targets) provides
  undo/redo, heading, emphasis, link, image, code, quote, list, table and divider
  actions without discarding the selection. Source/split editors soft-wrap with
  a measured line gutter; split preview hides the article side TOC rail.
- Touch targets are at least 44 CSS pixels, respect safe-area insets, and avoid
  hover-only actions.
- Selection, scroll position, and undo history survive preview updates and
  ordinary React renders; real-device IME/keyboard acceptance remains pending.

### Long-document responsiveness

- Keep the editor instance stable; do not replace its document from React on each
  keystroke or interrupt active IME composition.
- Use incremental syntax parsing and viewport-oriented rendering.
- Debounce preview work, cancel stale work, and render only changed blocks where
  practical. Avoid running Mermaid/KaTeX for the entire document per keystroke.
- Dynamically load expensive preview renderers. Measure with large Chinese and
  mixed Markdown documents rather than only short examples.

### Persistence and collaboration conflicts

- Save local recovery state to IndexedDB independently of network state.
- Show distinct states: local recovery saved, server draft saved, publish pending,
  published, save failed, and conflict.
- Server writes are atomic and carry a base revision/ETag. A mismatch returns a
  conflict; last-write-wins is forbidden.
- Preserve revision history with diff and restore. MCP-originated changes use the
  same revision checks and are identifiable for review.
- Any future service worker caches only the admin shell, never authenticated API
  responses, private drafts, previews, or media by default.

### Uploads and privacy

- Uploads have explicit progress, cancellation, bounded size/type/dimensions,
  safe retry behavior, and a recoverable relationship to the saved draft.
- Mobile photos should offer EXIF/GPS removal and clearly distinguish an
  optimized public derivative from an original file.
- Private article media never enters public upload/cache/thumbnail paths.

### Required real-device checks

- Current iOS Safari and Android Chrome with Chinese IME
- Long typing sessions, selection/autocorrect, paste, undo, and orientation changes
- Interrupted connectivity and process/browser restart recovery
- Two-device revision conflicts and restoration
- Large document responsiveness and memory usage
- Keyboard-only and screen-reader operation on desktop

Device emulation alone is not sufficient for release acceptance.

## Correct technical rendering

### Shared rendering pipeline

Public builds, private delivery, and admin preview use the same pinned Markdown
AST/schema and component mapping. Preview must not sanitize differently from the
published site.

### Mathematics

- Use a fixed KaTeX-compatible pipeline with `trust: false` and strict errors.
- Disallow unsafe TeX HTML, URL/resource escapes, arbitrary macros, and silent
  error fallback.
- Support inline/display math, horizontal overflow on small screens, accessible
  source/fallback text, dark mode, and print.
- Keep golden fixtures for fractions, matrices, aligned equations, symbols,
  Chinese annotations, and malformed input.

### Mermaid

- Pin the renderer version and use the same version for preview and production.
- Prefer build-time rendering in the real browser engine for layout fidelity;
  a headless browser is a build dependency, never a public runtime service.
- Disable HTML labels, click callbacks, arbitrary directives, and external fetches.
  Sanitize the resulting SVG and isolate diagram rendering failures.
- Preserve a source toggle and accessible description. Pan/zoom controls must be
  keyboard and touch accessible without breaking article scrolling.
- Keep golden fixtures for every legacy diagram actually used by imported posts.
  A renderer upgrade requires visual regression review.

### Legacy constructs

The importer must cover raw HTML, `:::tip`/other callouts, `<!-- more -->`, GFM
checklists/tables, math, Mermaid, code blocks, internal links, and media paths.
Unsupported constructs fail with article and block locations rather than being
silently dropped.

## Typography template program

Templates are complete editorial systems, not color presets. Each must define
desktop/mobile/dark/print behavior for body text, headings, metadata, links,
lists, blockquotes, code, tables, images/galleries, captions, callouts, math,
Mermaid, footnotes, and TOC.

Current template set:

1. **Metro Technical** — crisp sans typography, strong grid, square code and
   diagram frames, compact specifications, engineering/project documentation.
2. **Editorial Serif** — licensed self-hosted CJK serif option, generous reading
   rhythm, restrained captions and rules, essays and reflective long-form text.
3. **Swiss Research** — dense technical hierarchy, numbered sections, research
   tables/equations, wide desktop figures that collapse cleanly on mobile.
4. **Photo Journal** — photography-led sequencing, flexible image grids and
   full-bleed figures while retaining comfortable text measure and captions.
5. **Project Log** — milestone/status grids, issue tracking, specifications, and
   design-review comparisons for long-running hardware/software projects.

Every template has a dedicated interactive preview under `/design/<template>/`.
The index is `/design/`. Previews share the production design tokens and include
representative content rather than static screenshots. Their filenames use
`page.preview.tsx` and `layout.preview.tsx`; `pageExtensions` enables them only
during development or when `NORTHFRAME_INCLUDE_DESIGN_PREVIEWS=true` is explicitly
set for a review build. Production exclusion covers routes, navigation, and assets.
Photography
previews include an accessible dialog gallery with keyboard and touch controls.

Fonts must be appropriately licensed and preferably self-hosted without leaking
reader requests to third-party font CDNs. Subsetting must not break newly written
CJK text. The public layout consumes tokens/templates rather than hardcoding one
final typeface throughout components.
