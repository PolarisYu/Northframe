# Per-article layout templates

Status: implemented on `dev` and verified end-to-end (including a real publish
build on staging). Templates change **layout only**; writing stays ordinary
Markdown.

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
| `metro-technical` (default) | left meta rail + narrow reading column, mono metadata |
| `editorial-serif` | centred single column, serif body, slow-reading rhythm |
| `swiss-research` | research header with index/meta grid, numbered (`01 /`) section headings |
| `photo-journal` | oversized image-forward header, wide body, figure captions |
| `project-log` | status chips + milestone-style left rail |

- Missing `template` → `metro-technical`, so existing content needs no change.
- Unknown values are rejected by the strict front-matter schema, which runs at
  publish time (`promote`) and during the public build.
- The value is validated in `packages/content` (`articleTemplateSchema`); the
  web app maps it to a component in
  `apps/web/components/article-templates.tsx`.

## Authoring in the workbench

The editor toolbar has a **版式** selector:

- new drafts are created with complete metadata including
  `template: metro-technical`;
- choosing another template rewrites the `template:` line in the front matter
  (or appends it), marks the document dirty, and updates the editor content;
- **导出 MD / 保存草稿** then persist it like any other edit; publishing uses
  the value from front matter.

If a document has no front matter, the selector reports that it cannot apply a
template — add metadata first (or start from a new server draft).

## Writing differences

Templates do **not** introduce separate writing formats or structured syntax.
Every template renders the same Markdown (headings, lists, tables, code, math
and Mermaid once those renderers land) through the shared
`@northframe/ui/markdown` sanitized pipeline. The distinct feel comes from
header composition, column width, typeface and metadata presentation.

Structured constructs that would differentiate templates further — galleries
with EXIF, milestone/status blocks, `:::` directive blocks — are **not
implemented**. They belong to the later Phase 3 rendering work (explicit
directive allowlist, build-time image pipeline). Until then, a "photo journal"
article is still plain Markdown: large images and captions work, but there is no
dedicated gallery syntax.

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
- Production-build artifact scan still passes (142 files, no previews/canaries).
- Staging round-trip: a draft with `template: photo-journal`, promoted and built
  through the publish pipeline, served the photo-journal layout over HTTPS; an
  unknown template was rejected at promotion with the schema error.

## Not implemented

- Private articles use the shared standalone reading shell, not these templates
  (private template parity is later work).
- Structured directives, galleries/EXIF, milestone blocks.
- Template preview inside the editor (the selector changes metadata only; the
  admin preview uses the shared prose styles, not the final template chrome).
