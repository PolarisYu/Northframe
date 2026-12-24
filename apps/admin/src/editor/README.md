# Northframe Editor workbench

Both the published-article editor and Editor Lab use the standalone
`@northframe/editor` package (`packages/editor`). Vditor, Cherry Markdown,
CodeMirror wrappers, their serialization/security layers and self-hosted vendor
assets were removed; do not add a second editor core.

## Files

- `northframe-workbench.tsx` — Editor Lab shell: drafts/media panels, local
  IndexedDB recovery, front-matter template switching, public/private promotion,
  upload mode toggle, layout/fullscreen, and new editor integration.
- `northframe-workbench.css` — layout bridge between the workbench shell and
  `@northframe/editor`.
- `editor-workbench.css` / `workbench.css` — workbench and responsive drawer
  styling using Northframe tokens.
- `article-preview.css` / `preview-prose.css` — public template/prose style
  mirrors imported by `../northframe-editor-preview.tsx` (the preview component
  renders the shared `@northframe/article-view` template shells).
- `editor-layout.ts` — shared auto/manual layout decision + `nf-editor-layout`
  persistence (unit-tested).
- `recovery.ts` — IndexedDB local draft recovery with draft slug/base digest.
- `synthetic-document.ts` — deterministic 96-section synthetic long document.
- `layout-controls.tsx` — shared Auto/Manual + style selector.

## Rules

- Keep `@northframe/editor` free of Northframe business imports; host rendering,
  upload and labels go through `EditorAdapter`.
- Front matter stays outside the editor body and is recombined on change/save so
  metadata never appears in instant preview blocks.
- Keep the shared public renderer and template CSS mirrors aligned; preview uses
  public viewport breakpoints rather than pane container queries.
- Saving uses source-preserving Markdown directly; never serialize from
  intermediate HTML/DOM or strip hard breaks/task-list spacing.
- Editor Lab documents never write to a real article unless explicitly promoted;
  synthetic resets detach the server draft association.
