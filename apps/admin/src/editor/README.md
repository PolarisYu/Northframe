# Northframe CodeMirror editor lab

This directory is an isolated React + TypeScript + CodeMirror 6 prototype. It does
not perform server writes, load real articles, execute MDX, or integrate the
production Markdown renderer.

## Pinned runtime dependencies

The following direct `@northframe/admin` dependencies were installed on
2026-12-04 and passed admin typechecking/building:

- `@codemirror/commands@6.11.2`
- `@codemirror/lang-markdown@6.5.3`
- `@codemirror/language@6.13.1`
- `@codemirror/state@6.7.6`
- `@codemirror/view@6.44.2`

React and React DOM already exist in the admin workspace. No Markdown preview
package, HTML injector, MDX runtime, IndexedDB wrapper, or server SDK is needed
for this lab.

## Integration status (2026-12-04)

`EditorLab` is integrated into the authenticated admin console as a separate
Editor Lab view. It is loaded through `React.lazy` only after the user selects
that view. The overview still reports server writes as disabled; no article,
publish, or MCP mutation endpoint was added.

The editor's outer document/header was adapted to the surrounding admin session,
and a pending recovery write is flushed on unmount as well as page hide. The lab
makes no save or publish network requests.

Admin typechecking and production build pass. The initial admin JavaScript chunk
is approximately 228 KB; the lazy editor chunk is approximately 539 KB. Vite's
large-chunk warning remains visible rather than being suppressed.

## Implemented lab behavior

- One `EditorView` per mounted `CodeMirrorEditor`; React props update callback
  refs rather than replacing the document. Preview changes and mobile pane
  switches do not unmount the editor.
- Composition events pause preview updates. Explicit whole-document replacement
  is refused while CodeMirror reports an active composition.
- Incremental Markdown syntax parsing, line wrapping, selection drawing, undo
  history, keyboard shortcuts, and viewport-rendered CodeMirror content.
- Desktop split panes; narrow full-width source/preview tabs. Both panes remain
  mounted. The toolbar is in normal flex/sticky layout rather than overlaying the
  selection, has safe-area padding, and all controls are at least 44 CSS pixels.
- Undo, heading, bold, link, code, and math-source insertion.
- Debounced native IndexedDB recovery with serialized writes, initial restoration,
  best-effort hidden/page-exit flushing, and status independent of the visibly
  disabled simulated server state.
- A deterministic synthetic 96-section long-document generator, bounded to 200
  sections for direct calls. It never reads real content.
- A small React-element preview: strings are escaped by React, link schemes are
  filtered, images are not fetched, raw HTML remains text, and math remains
  source. There is no `dangerouslySetInnerHTML` and no MDX execution.

## Pure tests

From the repository root on Node.js 24:

```sh
npm test --workspace @northframe/admin
```

These tests use native TypeScript type stripping and do not require CodeMirror to
be installed. They cover the pure preview model, URL filtering, recovery-record
validation, and deterministic generator. They are not browser, IndexedDB
integration, React, IME, performance, or real-device tests.

## Browser verification completed on 2026-12-04

- Real local admin login/logout before entering the lab
- Chinese Markdown editing and safe preview updates without console errors
- Recovery of a unique marker after a full page reload
- Raw `<script>` content displayed as text without creating a preview script node
- Synthetic 96-section document generation: 78,951 saved characters
- Scrolling to the final section with viewport rendering intact
- Lazy editor loading through the Editor Lab view

## Required later verification

- Additional React Strict Mode setup/cleanup/re-setup and mobile keyboard checks.
- IndexedDB denied/unavailable, quota/abort, reload restoration, stale-write, and
  malformed-record cases in real browsers.
- Keyboard and screen-reader review, dark/forced-colors, reduced motion, narrow
  viewport overflow, and selection visibility with the mobile keyboard.
- Long mixed Chinese/English typing, composition, paste, selection, undo, and
  orientation checks on actual iOS Safari and Android Chrome. No real-device
  testing is claimed by this lab.
- Replace the limited preview with the shared sanitized production AST pipeline
  in a separately reviewed change; do not add raw HTML or MDX execution here.
