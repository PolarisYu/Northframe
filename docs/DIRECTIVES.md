# Structured directives (`:::`) and galleries

Status: implemented on `dev` and verified with unit/render tests plus a real
review build. Writing stays ordinary Markdown; directives add block-level
structure that the shared renderer turns into styled, sanitized HTML.

## Supported syntax

A directive is a block whose first line starts with `:::` and a name, and whose
closing line is `:::` alone:

```markdown
:::tip 阅读提示
正文仍然走同一套 Markdown 消毒与渲染管线。
:::

:::warning
注意：未复现的问题不要当成已修复。
:::

:::details 展开查看细节
折叠的内容。
:::

:::gallery 拍摄记录
![山](/media/ab/cd/mountain.webp "清晨的山脊")
![城](https://example.com/city.webp)
:::
```

| Name | Rendered as |
| --- | --- |
| `tip` | 提示块（成功色边线） |
| `note` | 说明块（中性边线） |
| `info` | 信息块（强调色） |
| `warning` | 警告块（警告色） |
| `danger` | 危险块（危险色） |
| `success` | 成功块（成功色） |
| `details` | 原生 `<details>` 折叠块，`title` 作为摘要 |
| `gallery` | 图片网格，`title` 作为分组标题 |

- `::: name 标题` and `:::name 标题` are both accepted (case-insensitive).
- Up to three leading spaces are tolerated on the opening/closing lines.
- Unknown names, stray or unclosed markers are kept as literal Markdown text —
  nothing is silently reinterpreted or swallowed.
- Fenced code blocks are highlighted with 192 registered lowlight grammars on
  public/private pages (37 common grammars in the workbench preview); explicit
  `language-*` tags are preferred, unlabelled blocks use auto-detection, and
  `text`/`txt`/`plaintext` stay unhighlighted. Highlighted spans are sanitized.
- Markers inside fenced code blocks (``` or ~~~) are **not** parsed, so examples
  in technical articles stay intact.

## Gallery rules

- One image per line: `![alt](src "caption")`; a non-image text line becomes
  the caption of the previous image (Markdown emphasis is stripped).
- Allowed sources: `/media/...`, `/private-media/...`, other root-relative
  paths, and `https://...`. Protocol-relative `//host`, `data:` and
  `javascript:` sources are dropped.
- A gallery with no valid images falls back to rendering its raw content as
  Markdown instead of disappearing.

## Rendering and safety

- Inner content goes through the **same** `react-markdown` + `rehype-sanitize`
  allowlist as normal articles; event handlers, scripts, iframes and dangerous
  URLs are removed.
- Directive titles are rendered as text, never HTML.
- The renderer outputs only our own elements (`nf-callout`, `nf-details`,
  `nf-gallery`) with tokens from `packages/ui`; no new palette or radius.
- Private pages receive the same classes and have matching styles in the
  standalone private shell.
- Because the renderer output is generated React markup, directives cannot
  inject arbitrary HTML.

## Editing

- Type the blocks directly; they are plain Markdown text.
- Vditor's IR/preview keeps `:::` as literal text (it supports GitHub-style
  callouts instead), so the workbench has a **结构化预览** toggle that renders
  the current document with the same shared pipeline as the site. Use it to
  check callouts, `details` and galleries before saving/publishing.
- `:::gallery` does not upload images by itself; upload with the toolbar
  (公开/私密归属可选) and reference the returned URL.

## VanBlog compatibility

Legacy VanBlog articles use `:::tip`-style containers (and `::: warning` etc.).
The parser accepts both spacing variants, so those blocks will render after
migration. `<!-- more -->` remains the excerpt marker handled by the content
loader.

## Verification

- Web tests cover container/title parsing, variant classes, fenced-code
  immunity, unknown/unclosed literal fallback, CRLF input, gallery source
  validation and captions, empty-gallery fallback, title escaping, inner
  `<script>`/`<iframe>` sanitization, full/common grammar highlighting,
  auto-detection and the client-gallery grammar boundary.
- Review build with a real article: 2 callouts, 1 collapsible details block and
  a 2-item gallery rendered; `window.__pwned` stayed undefined; no script nodes
  in the output. (The first screenshot used placeholder image paths; a real
  media file loaded at 640×420 with its caption once the media root was served
  correctly.)
- Staging round-trip: upload → draft with `:::tip`, `:::warning` and a gallery
  referencing the uploaded `/media/...` file → promote → publish build. The
  served page contained the callout classes and gallery grid, and the gallery
  image returned `200 image/webp`. Smoke content was removed and republished
  afterwards.
- Five demo articles (`docs/TEMPLATES.md`) ship with the public content and
  exercise every directive; staging served all five layouts, their callouts and
  details, and the photo-journal gallery image (`200 image/webp`).

## Not implemented

- Nested directives (a directive inside another); only one level is parsed.
- GitHub alert syntax (`> [!NOTE]`) in the shared renderer (Vditor supports it
  in the editor only).
- EXIF extraction, lightbox/fullscreen galleries, responsive image variants.
- Structured `project-log` milestone blocks (use headings/lists for now).
