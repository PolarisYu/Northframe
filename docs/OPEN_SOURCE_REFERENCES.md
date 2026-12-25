# Open-source reference evaluation

Reviewed on 2026-12-03; updated on 2026-12-25 to record the completed editor
decision. Repository activity and licenses must be checked again before a
dependency is pinned or source code is copied.

## Editor candidates

| Project | License / status | What is useful | Northframe decision |
| --- | --- | --- | --- |
| [SilverBullet](https://github.com/silverbulletmd/silverbullet) | MIT, actively maintained | CodeMirror 6 frontend, Markdown files, extensible editing UI | Study the editor interaction and offline architecture. Do not import its Rust server, Lua execution, or headless-Chrome runtime. |
| [Vditor](https://github.com/Vanessa219/vditor) | MIT, actively maintained | WYSIWYG, instant-rendering and split modes, Chinese Markdown ecosystem, diagrams/math | Interaction blueprint for the early editor. Vditor assets and dependency were removed; current Northframe Editor is an independent block-aware implementation. |
| [Cherry Markdown](https://github.com/Tencent/cherry-markdown) | Apache-2.0 plus documented third-party licenses, actively maintained | Mobile feature list, formulas, Mermaid, toolbars, multiple modes | Evaluated early; source, CSS and dependency removed. |
| [Milkdown](https://github.com/Milkdown/milkdown) | MIT, actively maintained | Plugin-driven ProseMirror WYSIWYG with a Markdown ecosystem | Not the default. Consider only if raw HTML, comments, directives, math, and all imported Markdown survive lossless round trips. |
| [Joplin](https://github.com/laurent22/joplin) | Mixed/per-component licensing; repository metadata reports `NOASSERTION` | Real iOS/Android editing, offline data, synchronization and conflict handling | Study behavior and tests only; do not copy code without a per-file license review. |
| [HedgeDoc](https://github.com/hedgedoc/hedgedoc) | AGPL-3.0, actively maintained | Collaborative Markdown workflows and technical rendering | Interaction reference only for now. Do not copy implementation into Northframe without an explicit licensing decision. |

Northframe uses `@northframe/editor` as its sole editor core. Vditor, Cherry
Markdown and CodeMirror wrappers, assets and dependencies have been removed.
Do not reintroduce a second editor or fallback bundle; future editor validation
stays on the `@northframe/editor` path with representative long Chinese
documents, IME operations, offline recovery, media upload and mobile UI tests.

## Other references and bundled assets

| Project | License | How Northframe references or uses it |
| --- | --- | --- |
| [NextMe](https://github.com/hamster1963/NextMe) | Apache-2.0 | Architecture and visual reference for static Next.js publishing, local content, build-time assets, RSS/sitemap and lightweight interactions. No personal content or branding is redistributed. |
| [Pixelarticons](https://github.com/halfmage/pixelarticons) | MIT | 54 Pixelarticons v2.4.2 icons are bundled in the Pixel Macintosh dynamic background. |
| [OpenCode](https://github.com/anomalyco/opencode) | MIT | File-type icons are bundled as local code-block language logos. |

## Mermaid and technical rendering

### Direct candidate: `rehype-mermaid`

- MIT: https://github.com/remcohaszing/rehype-mermaid
- Uses `mermaid-isomorphic` and Playwright for real browser layout outside the browser.
- Fits the existing Rehype pipeline and offers `MarkdownAsync` integration.
- `img-svg` and `img-png` can emit responsive light/dark `<picture>` output.
- Keeping SVG inside an image document avoids injecting arbitrary Mermaid SVG into
  the article DOM; output handling still requires URL/CSP/sanitization tests.

Northframe integration constraints:

1. Playwright/Chromium is a reviewed build-only dependency, never a public service.
2. Pin Mermaid and browser versions; do not auto-update diagram output silently.
3. Replace the plugin's permissive error fallback. Invalid diagrams must fail the
   build with an article/block location, never remove the source block silently.
4. Use strict Mermaid configuration, no remote CSS/assets, and explicit font files.
5. Retain an accessible description/source view and mobile overflow/pan behavior.
6. Run golden and visual regression fixtures for every imported legacy diagram.

### Math and content AST

Keep Unified/Remark/Rehype rather than building a Markdown parser. Use KaTeX
through a local rehype plugin so the generated markup and the loaded stylesheet
share one pinned version, with strict trust and error settings. If required
legacy formulas exceed KaTeX support, evaluate MathJax explicitly rather than
silently accepting broken output.

## Patterns deliberately avoided from NextMe

- Full article source passed into client list components
- Build rendering that writes into the source `public` directory
- Path-only image cache identity
- Independently generated heading IDs and TOC slugs
- Inconsistent article URLs across cards, RSS, sitemap, and metadata
- Executing arbitrary submitted MDX or unbounded remote image fetching

Northframe keeps the useful repository/static-route separation while replacing
those implementation details with typed projections, staged assets, a shared AST,
one route helper, and sanitized Markdown.
