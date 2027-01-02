# Northframe Editor admin integration

The unified article editor (`../article-editor.tsx`) edits both published
articles and server drafts with the standalone `@northframe/editor` package
(git submodule at `packages/editor`, upstream
<https://github.com/PolarisYu/Northframe-Editor>). Vditor, Cherry Markdown,
CodeMirror wrappers, their
serialization/security layers and self-hosted vendor assets were removed; do
not add a second editor core. The former standalone Editor Lab page was
removed and its draft/new-article workflow now lives under the articles view.

## Files

- `../article-editor.tsx` — shared editor shell for published articles and
  server drafts: metadata/cover form, template preview, layout/fullscreen,
  If-Match save/conflict handling, revisions (published), public/private
  promotion and draft deletion, the inline image upload owner toggle
  (公开 `/media/` vs 私密 `/private-media/`, used by picker, drag/drop and Ctrl+V
  paste), Markdown source syntax highlighting through the shared
  `packages/editor/src/highlight.ts` overlay, and local IndexedDB recovery.
- `../posts-panel.tsx` — articles view with published/draft/all tabs,
  new-article draft creation, duplicate, unpublish, delete and draft delete.
- `editor-layout.ts` — shared auto/manual layout decision + `nf-editor-layout`
  persistence (unit-tested).
- `preview-toc.ts` / `preview-toc-core.ts` — incremental block-cached preview
  table of contents built from editor blocks (unit-tested) so typing in long
  articles does not re-parse the whole Markdown document for headings.
- `layout-controls.tsx` — shared Auto/Manual + style selector.
- `recovery.ts` — IndexedDB local recovery keyed by editor document
  (`post:<slug>` / `draft:<slug>`) with content, timestamp and base digest.
  Legacy `northframe-editor-lab` records (schema 1) are ignored.
- `article-preview.css` / `preview-prose.css` — public template/prose style
  mirrors imported by `../northframe-editor-preview.tsx` (the preview component
  renders the shared `@northframe/article-view` template shells).

## Rules

- Keep `@northframe/editor` free of Northframe business imports; host rendering,
  upload and labels go through `EditorAdapter`. Clipboard/drag image extraction
  lives in `packages/editor/src/clipboard.ts`; toolbar picker, drag/drop, source/
  instant textareas and a window-level paste listener (when focus is inside the
  editor or nothing is focused) all funnel into `uploadFiles` →
  `adapter.uploadImage`, so the host's public/private upload choice applies to
  Ctrl+V pasted screenshots too.
- Front matter stays outside the editor body and is recombined on change/save so
  metadata never appears in instant preview blocks.
- Keep the shared public renderer and template CSS mirrors aligned; preview uses
  public viewport breakpoints rather than pane container queries.
- Saving uses source-preserving Markdown directly; never serialize from
  intermediate HTML/DOM or strip hard breaks/task-list spacing.
- Drafts never write to a real article unless explicitly promoted; draft saves
  use the versioned draft API with `If-Match` and never last-write-wins.
- Draft saves tolerate incomplete front matter; strict public-schema
  validation runs before promotion and for published-article saves.
