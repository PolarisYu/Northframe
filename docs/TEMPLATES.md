# Per-article layout templates

Status: implemented on `dev` / `main` and shipped in `v0.1.0-beta.4`, verified
end-to-end (including a real publish build on staging). Templates change
**layout only**; writing stays ordinary Markdown.

## Selecting a template

Add an optional `template` field to the article front matter:

```yaml
---
title: 城市切片
slug: street-photography
template: photo-journal
...
---
```

Allowed values and defaults:

| Value | Layout |
| --- | --- |
| `metro-technical` (default) | left **chapter TOC** + narrow reading column, mono metadata |
| `editorial-serif` | centred single column, serif body, slow-reading rhythm (unchanged) |
| `swiss-research` | research header with index/meta grid, numbered (`01 /`) section headings, sticky left TOC rail on wide screens, collapsible TOC on narrow screens |
| `photo-journal` | oversized image-forward header, wide body, figure captions, grid / polaroid-stack / lightbox viewing |
| `project-log` | status chips + **timeline nodes from h2** + left chapter TOC |

Navigation: category/tags live in the article's top metadata row; the left rail
(Metro/Log) is a clickable chapter table of contents generated from h2/h3
headings, with a collapsible TOC on narrow screens. The article body stays the
only visual subject.

示范文章（随示例内容发布，可直接打开参考）：

- `/post/demo-metro-technical/`
- `/post/demo-editorial-serif/`
- `/post/demo-swiss-research/`
- `/post/demo-photo-journal/`
- `/post/demo-project-log/`

每篇演示该版式下的标题、表格、代码块、提示块、折叠块与（摄影篇）图集写法。

- Missing `template` → `metro-technical`, so existing content needs no change.
- Unknown values are rejected by the strict front-matter schema, which runs at
  publish time (`promote`) and during the public build.
- The value is validated in `packages/content` (`articleTemplateSchema`); the
  web app maps it to a component in
  `apps/web/components/article-templates.tsx`.

## Authoring in the unified article editor

The metadata form has a **版式** selector (for published articles and drafts alike):

- new drafts are created with complete metadata including
  `template: metro-technical`;
- choosing another template rewrites the `template:` line in the front matter
  (or appends it), marks the document dirty, and updates the preview;
- **保存草稿** (draft) or **保存** / **保存并发布** (published article) then
  persists it like any other edit; publishing uses the value from front matter.

If a document has no front matter, the form cannot be filled until metadata is
added (start from a new server draft).

## Article front-matter standard

Keep one canonical key order so articles stay diffable and the strict schema
reports the same field first:

```yaml
---
title: "标题"
slug: "slug"
summary: "一句话导语"
publishedAt: "2026-01-01T00:00:00.000Z"
updatedAt: "2026-02-01T00:00:00.000Z"   # optional
category: "电子"
tags: ["STM32", "硬件"]
cover: /media/vanblog/xxxx.webp          # optional
coverPosition:                           # optional, centre-relative crop offset
  x: 0                                   # -50 (left) .. 50 (right)
  y: 0                                   # -50 (top)  .. 50 (bottom)
top: 0
template: metro-technical
visibility: public
---
```

- `summary` is what home cards, search, RSS and the page description show. There
  is **no `<!--more-->` splitting**: write it as a self-contained 40–90 character
  teaser (what the post covers and why to read it), with no Markdown markers and
  no line breaks. Do not start with "前言" / "进度".
- `cover` accepts `/media/...` or `https://...`. Home and archive cards use it, or
  the first usable body image (Markdown or `<img>`) when it is absent. Skip code
  fences, off-site links and icons narrower than 400 px. On every article
  template, `cover` also fills the title header as a background image under a
  translucent gradient scrim; `photo-journal` no longer renders a separate
  full-width cover figure below the header. The scrim fades from 58% opaque at
  the top to fully opaque at the bottom, using white in the light theme and the
  dark scrim colour in the dark theme. Home/archive cards show SVG wordmarks with
  `object-fit: contain`; the title backdrop uses `object-fit: cover`. On narrow
  screens the collapsible chapter TOC renders as a sibling below the header, not
  inside it, so opening the TOC never stretches or re-crops the cover backdrop;
  it also keeps a 32px bottom margin before the article body begins.
- `coverPosition` records a manual crop offset relative to the image centre as
  `x`/`y` in the range `-50..50` (percentage points of CSS `object-position`);
  it maps to `object-position: calc(50% + x%) calc(50% + y%)` so the chosen
  centre adapts to responsive header aspect ratios without saving a new file.
  Omit it or use `{x: 0, y: 0}` to keep the default centre crop. The console
  article editor provides a draggable preview and sliders for this field.
- `visibility` stays `public` for listed posts, `unlisted` for review fixtures.
- Legacy `<!--more-->` and `<!-- more -->` lines are not used and should be
  removed; the article body itself is never rewritten by formatting passes.

## Writing differences

Templates do **not** introduce separate writing formats. Every template renders
the same Markdown through the shared sanitized pipeline. Structured blocks from
`docs/DIRECTIVES.md` (`:::tip/note/info/warning/danger/success/details/gallery`)
work in every template; the distinct feel comes from header composition, column
width, typeface and metadata presentation.

## Design-system rules

- Templates only compose shared tokens (`packages/ui/src/tokens.css`); they add
  no new palette, radius or shadow.
- `--font-serif` was added to the token file for the editorial/research
  templates (documented rendering reason: serif long-form reading), with a
  system serif fallback stack so no licensed font must load yet.
- Each template keeps the same app shell, navigation, focus and motion
  behaviour.

## Verification

- `packages/content` tests cover the default value, all five accepted values and
  rejection of an unknown template.
- Local review build with five synthetic posts (one per template): each
  `/post/<slug>/` rendered its own `template-*` layout and screenshot review
  confirmed distinct typography/structure.
- Production-build artifact scan still passes (634 public artifact files, no previews/canaries).
- Staging round-trip: a draft with `template: photo-journal`, promoted and built
  through the publish pipeline, served the photo-journal layout over HTTPS; an
  unknown template was rejected at promotion with the schema error.
- Photo Journal viewing modes (2026-12-07): grid / polaroid stack with
  previous/next buttons and arrow keys. Click-to-zoom is now a shared lightbox
  used by every article image (not only Photo Journal): blurred backdrop,
  contained photo without a frame, smooth wheel zoom with drag-to-pan,
  top-right close button and Escape close with scroll restoration. The demo article groups 9 synthetic illustration-style
  SVG placeholders and 12 synthetic travel-style SVG placeholders, with captions describing the demo content.
  The stack mimics a hand-held pile: the top card pulls out to one side, the
  next card rises and straightens, then the pulled card settles at the bottom;
  up to three unused cards show their edges at deterministic per-photo tilts of
  up to ±3.4° (a `+N` counter represents deeper photos). The pile height is the
  tallest complete
  frame, including wrapped captions, so the copy below never moves; only the top
  card is exposed to keyboard focus and assistive technology. The new caption
  surfaces token by token (CJK per character) instead of appearing as a whole
  line.
  Navigation uses narrow, translucent `<` / `>` bars in reserved gutters outside
  the pile; they stay quiet until hover or keyboard focus. The default view is
  the pile, and switching to the tightly packed two-column masonry (one column
  on narrow screens) animates the same cards into place through the View
  Transition API when available.
  Frames keep each photo's own aspect ratio (centre-aligned) instead of
  letterboxing inside a fixed frame. Photos taller than a 1.2 aspect ratio
  shrink the whole card uniformly without cropping; wide photos keep full width.
  Background cards keep their natural size and centers, so they may show around
  the current photo. The pile keeps the tallest displayed frame's height and its
  side bars span the full pile height. The pile scales down with the column, so
  it never spills past a narrow page. The polaroid paper, edge and caption colors
  are theme tokens: in dark mode the frame is a low-contrast charcoal instead of
  bright white.
  "Next" pulls the top card fully out of the pile and reinserts it at the
  bottom; "Previous" is the mirrored sequence: the bottom card slides out from
  beneath the pile (kept at a low z-index so it emerges from under the other
  photos), then is raised and slides back over the current photo. The shared
  lightbox has no previous/next controls, caption or frame: it shows one photo
  contained in the viewport over a blurred backdrop, zooms smoothly with the
  wheel (animated transform), can be panned by dragging while zoomed, has a
  translucent close button that darkens on hover, closes on Escape, and
  restores focus to the trigger. While a card travels past the page edge, horizontal
  overflow is reference-counted and clipped for the animation only, so multiple
  galleries cannot clear each other's guard or flash a horizontal scrollbar.
  Arrow keys apply only to the gallery/dialog that contains focus; every gallery
  has unique View Transition names.
- Project Log (2026-12-07): h2 headings render as timeline nodes (vertical rail
  + accent dot), and Metro/Log side rails are now clickable chapter TOCs with
  matching heading anchors; category/tags moved to the top metadata row.
- Project Log nodes (2026-12-10): each h2 node is a native `<details>`
  disclosure, collapsed by default, with a larger 13px rail marker and a
  `+`/`−` affordance. The TOC keeps every h2/h3 entry; following one opens the
  containing node before scrolling to the heading. Without JavaScript the full
  article stays visible. Swiss
  keeps its collapsible TOC available at desktop and narrow widths.
- Heading anchors and TOC entries come from the same CommonMark/GFM AST. A
  document-wide collision-proof allocator covers duplicate/symbol-only headings,
  inline links/entities/HTML, Setext and indented headings without treating code
  fence contents as sections.
- Fenced code blocks are highlighted at build time with 192 lowlight grammars;
  unlabelled blocks use automatic detection, while `text`/`txt`/`plaintext` stay
  plain. Inline code is untouched. Highlight spans pass the existing sanitizer
  and use shared `--syntax-*` tokens rather than a third-party theme or CDN.
  Public/private rendering imports the full registry through
  `@northframe/ui/markdown-full`; the admin editor preview uses the base renderer's common
  subset so the editor bundle does not ship every grammar.

## Not implemented

- Private articles use the shared standalone reading shell, not these templates
  (private template parity is later work).
- EXIF metadata extraction and structured milestone blocks.
- Template preview inside the editor (the selector changes metadata only; the
  admin preview uses the shared prose styles, not the final template chrome).
