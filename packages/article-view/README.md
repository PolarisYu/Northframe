# @northframe/article-view

Shared article template shell components for the public site and admin preview.
The package renders the five template frames (Metro Technical, Editorial Serif,
Swiss Research, Photo Journal, Project Log) and leaves every host-specific
concern injectable:

- Markdown pipeline/body (`body`)
- back link (`renderBackLink`)
- cover image (`renderCover`)
- metadata row (`renderMeta`)
- side-rail TOC (`renderToc`) and mobile disclosure TOC (`renderAfterHeader`)
- project-log client UI (`afterBody`)

The public web app passes Next.js links, view counters, public TOC components
and interactive Photo Journal galleries. The admin editor preview passes inert
preview equivalents and anchored Markdown blocks from `@northframe/editor`.
Both use identical template markup and class names; template/prose CSS lives in
the host stylesheets (`apps/web/app/globals.css` for public output and the
`nf-prose-preview` / `nf-article-preview` mirrors for the admin preview), which
are kept in sync and exercised by public/admin rendering tests.
