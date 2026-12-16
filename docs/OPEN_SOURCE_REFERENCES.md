# Open-source reference evaluation

Reviewed on 2026-12-03. Repository activity and licenses must be checked again
before a dependency is pinned or source code is copied.

## Editor candidates

| Project | License / status | What is useful | Northframe decision |
| --- | --- | --- | --- |
| [SilverBullet](https://github.com/silverbulletmd/silverbullet) | MIT, actively maintained | CodeMirror 6 frontend, Markdown files, extensible editing UI | Study the editor interaction and offline architecture. Do not import its Rust server, Lua execution, or headless-Chrome runtime. |
| [Vditor](https://github.com/Vanessa219/vditor) | MIT, actively maintained | WYSIWYG, instant-rendering and split modes, Chinese Markdown ecosystem, diagrams/math | Build a small comparison prototype. Require self-hosted assets, sanitization, long-document/mobile measurements, and source-fidelity tests before adoption. |
| [Cherry Markdown](https://github.com/Tencent/cherry-markdown) | Apache-2.0 plus documented third-party licenses, actively maintained | Mobile feature list, formulas, Mermaid, toolbars, multiple modes | Evaluated early and rejected in favour of Vditor IR; source, CSS and dependency removed on 2026-12-16. |
| [Milkdown](https://github.com/Milkdown/milkdown) | MIT, actively maintained | Plugin-driven ProseMirror WYSIWYG with a Markdown ecosystem | Not the default. Consider only if raw HTML, comments, directives, math, and all imported Markdown survive lossless round trips. |
| [Joplin](https://github.com/laurent22/joplin) | Mixed/per-component licensing; repository metadata reports `NOASSERTION` | Real iOS/Android editing, offline data, synchronization and conflict handling | Study behavior and tests only; do not copy code without a per-file license review. |
| [HedgeDoc](https://github.com/hedgedoc/hedgedoc) | AGPL-3.0, actively maintained | Collaborative Markdown workflows and technical rendering | Interaction reference only for now. Do not copy implementation into Northframe without an explicit licensing decision. |

Northframe uses Vditor as its sole editor core (self-hosted assets). CodeMirror 6
was an early prototype only and its source/dependencies were removed on
2026-12-16. Do not reintroduce a second editor or fallback bundle; future editor
validation stays on the Vditor path with representative long Chinese documents,
IME operations, offline recovery, media upload and mobile UI tests.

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
