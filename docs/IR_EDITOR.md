# Typora-style Instant Rendering editor evaluation

Status: **Vditor 4.0.1 is the sole editor core** (approved for Beta 2 and
shipped in the `v0.1.0-beta.4` baseline). Source fidelity, sanitization and
remote-image policy have explicit verification. Legacy Cherry Markdown and
CodeMirror prototypes, dependencies and dead lab files were removed on
2026-12-16. Real-device Chinese IME/keyboard and sustained typing checks remain
follow-up validation items.

> Branch `feature/northframe-editor` update (2026-12-24): the published-article
> editor now uses `@northframe/editor`, a block-aware lossless Markdown editor
> with adapter-driven public template preview and anchor-based scroll sync.
> This document records the historical Vditor evaluation; see
> `docs/NORTHFRAME_EDITOR.md` and `packages/editor/README.md` for the new editor
> architecture. Editor Lab draft workbench migration is the remaining step
> before removing the Vditor wrapper.

## Why the editor direction changed

Cherry Markdown 0.11.14 was integrated early for its mature workbench, Northframe
styling, KaTeX, Mermaid and sanitized preview, but it remained a source editor with
a separate preview and did not provide true line-level Instant Rendering. It has
since been removed.

The owner prioritizes the Typora interaction, especially for mobile: completed
valid Markdown becomes prose in place while incomplete syntax remains source.
CSS-only marker hiding is forbidden because it breaks selection, cursor mapping
and IME.

Vditor 4.0.1 `mode: 'ir'` was selected for the Northframe workbench shell and is
now the only editor implementation.

## Current implementation

- `apps/admin/src/editor/vditor-workbench.tsx` — editor integration
- `apps/admin/src/editor/vditor-workbench.css` — token/typography adaptation
- `apps/admin/src/editor/workbench.css` — neutral shared workbench shell
- `apps/admin/src/editor/vditor-serialization.ts` — save/export serialization
- `apps/admin/src/editor/vditor-security.ts` — preview image-source policy
- `scripts/stage-vditor-assets.mjs` — self-hosted runtime assets
- `scripts/check-vditor-fidelity.mjs` — read-only legacy-corpus fidelity report
- `apps/admin/index.html` — admin document CSP for images

The shared workbench shell now lives in the neutral `workbench.css`; Cherry
Markdown/CodeMirror source, CSS, dependencies and dead lab files were removed.

### Shared public-site preview

The editor's split preview and side preview panel render through the same
`@northframe/ui` Markdown pipeline as the public site (including `:::tip`,
`:::note`, details, galleries, KaTeX and Mermaid), styled by
`apps/admin/src/editor/preview-prose.css`. Preview metadata/front matter chooses
the matching public article template frame (`apps/admin/src/article-preview.tsx`
plus `article-preview.css`): Metro Technical side TOC, Editorial Serif column,
Swiss Research numbered headings, Photo Journal header/body and Project Log
timeline. Vditor's internal Lute preview is hidden; its toolbar eye button
toggles the shared preview panel and fullscreen uses a shell-level mode so both
split panes remain visible. The published-article editor reuses the same
template preview beside its SV source in split mode. Split source and preview
scroll positions stay aligned proportionally, and publish/more menus close on
outside click, action, sibling open or Escape. Code blocks in the preview use
the same OpenCode-style header as the public site: borderless 16px SVG language
logo plus language name or optional filename, copy button and client-side
collapse for long snippets. Expansion uses the same 200ms `max-height` easing,
160ms gradient fade and rotating chevron as body `:::details` disclosures, with
all chrome styles shared from `components.css`.

### IR preview surfaces

Vditor wraps math, Mermaid, HTML blocks and code blocks in `<pre>` preview
elements. A broad `pre` rule made all of them dark, which hid formula text in the
light theme and left Mermaid/HTML as black blocks. Styling is now scoped:

- only `[data-type="code-block"]` without Mermaid gets the dark code surface and
  the `github-dark` highlight theme
- math, HTML and Mermaid previews use `--surface-subtle` / `--ink`
- IR source markers are transparent, so the caret no longer shows stray dark
  blocks at its corners
- `:has(.language-mermaid)` distinguishes Mermaid code blocks from normal code

This was reported from a Xiaomi 14 Ultra / Via browser session and verified in
both light and dark themes.

### Adaptive layout and toolbar

`editor-layout.ts` resolves the editor layout from user agent, pointer type,
viewport width and aspect ratio, plus an explicit preference stored in
`localStorage` (`nf-editor-layout`):

- `auto` (default): narrow/touch/portrait devices use single-column IR; a wide
  landscape desktop uses raw Markdown source + rendered preview in two columns
- `single`: always single-column IR
- `split`: source + preview on desktop; phones still stay single-column IR

The layout control in Editor Lab's dedicated top layout bar and on the
published-article editor has two explicit modes: **自动 / 手动**. In automatic mode it resolves the
layout from the viewport; switching to manual exposes a style selector for
`即时渲染` (single-column IR) or `双栏（源码 + 预览）` (SV source + template
preview). Both editors share the stored preference (`nf-editor-layout`), keep
the phone safeguard (phones stay single-column, split is disabled in the
selector), preserve unsaved Markdown when reinitializing Vditor, and the
published-article editor replaces Vditor's native fullscreen with a shell
fullscreen so source and template preview remain visible together. The resolver
is unit-tested for phones, phone landscape, portrait/landscape tablets, small
desktop windows and tall monitors. Editor Lab keeps its layout control in a
dedicated `workbench-layout-bar` above the editor (instead of the bottom
statusbar), so narrow/mobile layouts can switch without scrolling to the end;
the narrow layout is a single compact row of Auto/Manual buttons plus the style
select.

### Template-aware IR and mobile preview

Vditor IR is a contenteditable Lute pipeline: it cannot render Northframe `:::`
directives or the public React template chrome inline. The published-article
editor therefore adds `article-ir-templates.css` to align Vditor IR typography
(headings, quote/table/code scale and the Editorial Serif, Swiss Research and
Project Log heading treatments) with the selected public template. Vditor's
floating H1–H6 level markers are suppressed there (they overlapped the public
blue accent bars/borders) and replaced with the public h4/h5 marks, while Swiss
Research numbering and Project Log timeline markers are reset out of Vditor's
negative-margin pseudo layout. In single-column mode the editor exposes an
`编辑 / 公开预览` tab switch above the editor so phones can view the exact public
`ArticlePreview` pipeline (including directives) without split view; an inline
hint explains this and flags when the body contains `:::` custom blocks
(callouts, details, galleries with italic caption lines). Desktop split
continues to show the public preview beside the SV source, and changing
`template` updates either preview immediately.

Desktop uses a sticky top toolbar (the shell switches to `overflow: visible` so
Vditor's sticky toolbar can follow the document). Touch/narrow devices pin the
toolbar to the bottom of the viewport above the safe-area inset, with horizontal
scrolling and matching page padding.

Dropdown panels inside the fixed toolbar (heading levels, lists, etc.) are shown
as a scrollable bottom sheet directly above the toolbar. Without this they were
clipped inside the toolbar's 48px scroll box and required scrolling the toolbar
itself to reach the options.

Desktop split uses Vditor's SV source column plus the rendered preview. The SV
textarea is shown only in split mode; single-column mode keeps IR and hides SV.
Switching layouts reinitializes Vditor with the current Markdown, preserving
unsaved content. The `edit-mode`/`both` toolbar buttons stay removed because the
layout control owns mode selection.

Preview typography shares the Northframe prose rules with IR: headings, body,
links, inline code, code blocks, tables, math and Mermaid use the same font,
scale, colors and spacing. Preview HTML is refreshed from the input callback and
a debounced render; Vditor's WeChat device switcher remains hidden.

### Mobile caret visibility

`caret-scroll.ts` computes the scroll delta needed to keep the collapsed caret
inside a safe area. On compact devices the editor listens to focus, tap,
`selectionchange`, `input`, orientation and `visualViewport.resize` events, then
scrolls the caret's block above the fixed toolbar and soft keyboard:

- `visualViewport.offsetTop` / `height` provide the keyboard-reduced viewport
- the fixed toolbar height is subtracted from the safe bottom edge
- a collapsed zero-size caret falls back to its paragraph/heading/list/cell block
- scrolling is retried at 60/280/650 ms because keyboard animation is asynchronous
- browsers without `visualViewport` fall back to `innerHeight`
- selections (non-collapsed ranges) are left alone
- the nearest scrollable ancestor is used: normal mobile mode scrolls the page,
  Vditor fullscreen scrolls its internal `pre.vditor-reset` container instead of
  calling `window.scrollBy` uselessly

This covers Chromium-based Android browsers (Via, Chrome, WebView) and iOS Safari
where `visualViewport` is available. Real keyboard/caret behavior still needs
verification on physical devices.

Runtime configuration:

- Vditor `4.0.1`, exact dependency
- `mode: 'ir'` for single-column instant rendering; `mode: 'sv'` for the split
  source column (reinitialized with the current Markdown on switch)
- `cdn: '/vendor/vditor'`, assets staged into ignored
  `apps/admin/public/vendor/vditor/dist` before dev/build
- No external CDN requests
- Vditor's internal preview stays hidden; the split template preview is rendered
  in React from the same Markdown pipeline as the public site
- IndexedDB local recovery and the deterministic 96-section synthetic fixture
- Published-article editor: Vditor IR/SV body editor with auto/manual layout,
  shell-level fullscreen, gzip-compressed saves and public article-template
  previews (`Editorial Serif`, `Swiss Research`, `Photo Journal`, `Project Log`),
  template-matched IR typography and a mobile single-column `编辑 / 公开预览` tab
  switch
- Authenticated image upload is enabled: the server compresses to WebP, caps the
  long edge at 2560, strips metadata and stores content-addressed files under
  `storage/media`; article writes are enabled through the validated article API.
  See `docs/MEDIA.md`. Versioned server drafts (`docs/DRAFTS.md`),
  published-article editing with revisions (`docs/ADMIN.md`) and private
  article promotion (`docs/PRIVATE.md`) share the same admin authentication
  boundary.
- Existing admin authentication and public/admin hostname boundary unchanged

## Serialization and source fidelity

Vditor writes Markdown by serializing its live IR DOM through Lute. Reading that
DOM and calling Lute directly is not optional: `getValue()` alone loses data.

Verified defects and mitigations:

1. **Hard line breaks were silently removed.** Lute outputs `<br>` paragraphs
   without the trailing two spaces or backslash. The legacy corpus contains 113
   two-space hard breaks. `serializeVditorIr()` replaces real `<br>` elements with
   an invisible private-use token, serializes, then restores:
   - paragraphs and list items → two-space hard break
   - list continuations → indentation preserved
   - blockquotes → `>` prefix repeated on the next line
   - headings, table cells and link text → literal `<br>` (valid HTML)
2. **Task-list checkbox spacing grew on every save** (`- [ ] ` → `- [ ]  ` →
   `- [ ]   `). Normalization collapses to one space and lowercases `[x]`.
3. **Whitespace-only lines inside fenced code were re-indented on every pass.**
   They are emptied once so repeated saves converge; code text is untouched.
4. **Bare URLs were rewritten to `[url](url)`.** `gfmAutoLink` is disabled in the
   editor so source stays unchanged. The public renderer still auto-links.
5. **Table delimiter rows and cell padding were canonicalized.** Delimiters become
   `| --- |` while preserving alignment colons; padded cells remain padded.
6. **Frontmatter without a blank line after the closing `---` gained one.**
7. **Untouched documents are never re-serialized.** Save/export returns the exact
   original bytes until the user makes a real edit (`dirtyRef`).
8. **Serialization follows the live mode.** Single-column IR reads the IR DOM
   through `serializeVditorIr()`; desktop source mode reads the SV textarea through
   Vditor's public `getValue()`. Never read a hidden/stale pane.

Remaining byte-level canonicalization (semantics preserved, reported by the
fidelity script): blank-line placement, table padding, list indentation, trailing
spaces at paragraph ends, and percent-encoding of non-ASCII image URLs.

### Corpus verification

`npm run check:editor-fidelity -- --dir <markdown-directory>` reads Markdown
read-only, never copies it into the repository, and reports per-file line diffs
plus rendered-text equality.

Result against the 20-article VanBlog backup corpus:

- 20/20 files converge after the first normalized serialization
- 20/20 files have identical rendered text (no visible content loss)
- 0 invalid UTF-8 inputs
- 0 tokens leaked into output

The synthetic fixture in `vditor-roundtrip.test.mjs` covers frontmatter,
`:::tip`, `<!-- more -->`, task lists, tables, inline/block math, Mermaid, fenced
Markdown examples, raw HTML, footnotes, hard breaks and unsafe-looking text. It
asserts semantic retention and idempotence.

## Remote media and preview security policy

The admin document CSP restricts loads from article source and also blocks the
admin itself from being framed (`frame-src 'none'`, clickjacking defence):

```text
img-src 'self' data: blob:; media-src 'self' data: blob:;
frame-src 'none'; child-src 'none'; object-src 'none';
base-uri 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'
```

Browser verification with remote images, iframes, media and CSS produced CSP
violation messages and no execution: `naturalWidth === 0` for the remote image,
framing/plugin/media loads blocked, remote stylesheet blocked. The Markdown source
is preserved; the policy blocks loading, not editing.

Lute's sanitizer removes event handlers and `javascript:` attributes but still
keeps elements such as `<iframe src>`, `<embed src>`, remote `<video>/<audio>` and
`<link rel=stylesheet>`. `safePreviewHtml()` therefore removes frame/plugin/media/
link/meta/base/form elements and inline SVG from preview HTML, strips `srcdoc`,
`srcset`, `poster`, `action`, `background`, blanks remote image sources and unsafe
`href` values. The IR DOM keeps raw HTML as escaped source markers; any inert
element it renders is blocked by CSP.

Legacy remote images will show as broken in the editor until migration copies them
into local media. Production admin deployment must send the same policy in an HTTP
header, not rely on the meta tag alone.

## Performance measured in the browser

On the 96-section / 78,951-character synthetic document:

- 769 IR nodes, 20,208 DOM elements
- `serializeVditorIr()` ≈ 0.57 s; Vditor `getValue()` ≈ 0.54 s
- serialization is stable and does not leak the token

This is a large-document upper bound. Typical articles are much shorter. The
autosave path serializes once per debounce, so a long document can block briefly
after typing pauses. Real typing latency and memory still need measurement on
devices; do not claim this gate passed.

## Security corpus

`vditor-hostile-corpus.test.mjs` covers raw `<script>`, `onerror`/`onload`/
`ontoggle`, `javascript:` links, iframe/srcdoc, object/embed, remote media,
remote stylesheet, meta refresh, SVG and HTML-in-MathML.

- IR DOM contains no real script nodes or event-handler attributes; raw HTML stays
  escaped source text
- Sanitized preview plus `safePreviewHtml()` contains no script, iframe, object,
  embed, link, meta, video, audio or inline SVG
- Remote image `src`/`srcset`, `srcdoc`, `action`, `background` and unsafe `href`
  are removed or neutralised
- Browser run of the corpus: `window.__pwned` stayed undefined, dangerous loads
  were blocked by CSP, and the preview pane contained none of the blocked elements
- Raw HTML previews use the prose surface, not the code/math/mermaid box. An
  inert `<script>` block therefore renders nothing and leaves no empty box. The
  starter document shows a visible safe `<div>` note next to the inert script;
  "重置样例" restores it.

Production sends the admin CSP as an HTTP response header; automated hostile
corpus and sanitizer tests cover the policy. Full independent browser XSS audit
coverage and real-device Chinese IME/keyboard checks remain follow-up
validation items.

## Accessibility

Lighthouse on the Editor Lab: **accessibility 1.00** after fixes.

- Vditor's role-less upload toolbar `<div aria-label>` gets `role="button"` and
  Enter/Space activation
- The hidden file input gets an accessible name
- The character counter uses the stronger `--muted` token
- Inline code overrides Vditor's translucent blue background so accent text keeps
  a passing contrast ratio in light and dark themes
- `.vditor-ir__link` uses the Northframe accent

Best-practices remains 0.5 only because Vditor's hidden source textarea carries a
paste guard; it is `display: none` in IR mode and does not block real editing. SEO
audits are not targets: the admin document is `noindex,nofollow,noarchive`.
Forced-colors rules exist but still need real-device/assistive-technology checks.

## Browser verification completed

- In-place H1/H2, table, KaTeX and Mermaid rendering
- Mermaid uses Northframe blue/light-blue nodes, not Vditor defaults
- Dark theme uses Northframe tokens
- Raw `<script>` creates no script nodes and does not execute
- Desktop auto layout renders 763 px Markdown source + 763 px preview on the
  1525 px workbench; preview shows the heading, KaTeX and Mermaid and updates from
  the source textarea. Switching to single-column restores IR, and back to split
  reinitializes SV without losing the current Markdown.
- Layout button cycles auto → single (full-width 1525 px) → split; preference is
  persisted in `localStorage`
- Compact chrome simulation: toolbar `position: fixed`, bottom gap 0, section
  padding 56 px
- Workbench editor occupies all remaining width with panels closed
- 96-section document renders 96 H2 blocks / 769 IR nodes
- 390px layout smoke was completed before the CSP was added (single column,
  full-width editor, responsive top bar, hidden side panels, no overflow). The
  current `frame-src 'none'` policy intentionally blocks embedding the admin, so
  mobile layout must now be checked with device emulation or a real device.
- No external CDN requests; runtime assets are self-hosted
- Production admin build after lazy panel/editor splitting: ~261 KB initial JS
  (~80 KB gzip); the editor chunk (~854 KB raw / ~251 KB gzip, plus a shared
  Vditor chunk) and settings/management panels load on demand; formula/Mermaid
  assets remain self-hosted/lazily loaded
- `npm audit --omit=dev` (2026-12-20, `v0.1.0-beta.4`): 3 low entries from one
  KaTeX advisory (`GHSA-238p-pmpm-9mq7`), reached only through the nested
  `remark-math → micromark-extension-math → katex@0.16.47` parser dependency;
  rendering uses direct `katex@0.19.1` with `trust:false`
- 314 total project tests pass at `v0.1.0-beta.4` (root 3, admin 62, service
  135, web 97, content 17), including layout, caret, media upload,
  host-isolation, scheduled-backup, offsite-sync, compressed article-save,
  editor layout/preview and optional-page tests

An automated contenteditable fill/key sequence cannot faithfully exercise
Vditor's keyboard pipeline. It is not treated as proof of cursor-level IR behavior
or Chinese IME support.

## Blocking acceptance gates

1. **Real Chinese IME** — iPhone Safari and Android Chrome composition,
   candidates, selection, undo, autocorrect and long sessions.
2. **Mobile keyboard** — visual viewport, toolbar placement, safe areas, focus and
   orientation. The 390px iframe test is layout smoke only.
3. **Typing performance and memory** — sustained input, undo and autosave on real
   devices and the long-document fixture, not only one serialization call.
4. **Accessibility and theme** — toolbar keyboard navigation, focus,
   forced-colors, dark/light, no independent Vditor skin or rounded language.
5. **Final selection** — done on 2026-12-16: Vditor is the only wired editor,
   connects real versioned drafts, and legacy Cherry/CodeMirror source, CSS,
   dependencies and dead lab files were removed by owner approval.

## Commands

```sh
npm run dev
npm run typecheck
npm test
npm run build --workspace @northframe/admin
npm audit --omit=dev
npm run check:editor-fidelity -- --dir "<vanblog-backup-dir>"
```

Admin: `http://127.0.0.1:5173/`, then Editor Lab.

Vditor runtime assets must never load from a CDN. The workbench reads and writes
versioned server drafts (`docs/DRAFTS.md`); promotion and publishing use
`docs/PUBLISH.md`. Never call
`vditor.getValue()` directly for save/export; use `serializeVditorIr()` so hard
breaks survive.
