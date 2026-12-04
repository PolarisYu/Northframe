# Typora-style Instant Rendering editor evaluation

Status: isolated Vditor IR prototype implemented on `dev`; not accepted as the
final editor and not merged to `main`.

## Why the editor direction changed

Cherry Markdown 0.11.14 was integrated and accepted on desktop for its mature
workbench, Northframe styling, KaTeX, Mermaid and sanitized preview. It remains a
source editor with a separate preview and does not provide true line-level Instant
Rendering.

The owner prioritizes the Typora interaction, especially for mobile: completed
valid Markdown becomes prose in place while incomplete syntax remains source.
CSS-only marker hiding is forbidden because it breaks selection, cursor mapping
and IME.

Vditor 4.0.1 `mode: 'ir'` was selected for a focused prototype in the existing
Northframe workbench shell. Cherry remains a fallback until Vditor passes the
evaluation gates.

## Current implementation

Files:

- `apps/admin/src/editor/vditor-workbench.tsx`
- `apps/admin/src/editor/vditor-workbench.css`
- `scripts/stage-vditor-assets.mjs`

The shared workbench shell remains in `cherry-workbench.css` for now; it is reused
as the common layout while the editor core is being evaluated.

Runtime configuration:

- Vditor `4.0.1`, exact dependency
- `mode: 'ir'`
- `cdn: '/vendor/vditor'`
- Self-hosted Vditor assets staged from the exact npm package before dev/build
- No external CDN requests
- Cherry-style preview pane disabled (`preview.mode: 'editor'`); IR is full width
- IndexedDB local recovery and the deterministic 96-section synthetic fixture
- Simulated local image upload only; no server upload or article writes
- Existing admin authentication and public/admin hostname boundary unchanged

## Browser verification completed

- IR rendered H1/H2, table, KaTeX formula and Mermaid in place
- Mermaid uses Northframe blue/light-blue nodes rather than Vditor defaults
- Dark theme uses Northframe tokens
- No console errors, no external resources, no page-level horizontal overflow
- Raw `<script>` created no script nodes and did not execute
- Workbench editor occupies all remaining width with panels closed
- 96-section / 78,951-character synthetic document rendered 96 H2 blocks and 769
  IR nodes
- Vditor production build: approximately 302 KB editor JS and 64 KB editor CSS;
  formula/Mermaid runtime assets are self-hosted and lazily loaded
- 390px iframe check: single-column full-width editor, responsive top bar,
  hidden side panels, no horizontal overflow
- `npm audit --omit=dev`: 0 known vulnerabilities
- 37 total project tests pass, including a Vditor remote-image policy regression test

An automated contenteditable fill/key sequence cannot faithfully exercise
Vditor's keyboard pipeline. It is not treated as proof of cursor-level IR behavior
or Chinese IME support.

## Blocking acceptance gates

1. **Markdown source fidelity**: round-trip the representative legacy corpus with
   raw HTML, custom directives, `<!-- more -->`, frontmatter, tables, comments,
   math and Mermaid. Compare exact source before/after editing and formatting.
2. **Real Chinese IME**: iOS Safari and Android Chrome composition, candidates,
   selection, undo, autocorrect and long typing sessions.
3. **Mobile keyboard**: visual viewport, toolbar placement, safe areas, focus
   scroll and orientation changes.
4. **Remote media policy**: confirm Vditor's IR image rendering cannot fetch
   arbitrary external image URLs. If it can, add a custom renderer/URL policy
   before accepting.
5. **Security corpus**: raw HTML/event attributes/unsafe URLs/Mermaid config in
   both IR and preview, with no script execution.
6. **Long-document performance**: typing latency, memory, undo and local-save
   behavior on the 96-section fixture, not only initial render.
7. **Workbench integration**: accessible toolbar, keyboard navigation, focus,
   dark/forced-colors, loading and error states.
8. **Final choice**: if Vditor passes, replace Cherry in the shell and remove the
   unused editor rather than maintaining two visual languages.

## Commands

```sh
npm run dev
npm run typecheck
npm test
npm run build --workspace @northframe/admin
npm audit --omit=dev
```

Admin: `http://127.0.0.1:5173/`, then Editor Lab.

Vditor runtime assets are staged into ignored
`apps/admin/public/vendor/vditor/dist` by `predev`/`prebuild`. They must never be
loaded from a CDN. No server write API exists for this editor prototype.
