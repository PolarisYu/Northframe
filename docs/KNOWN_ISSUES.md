# Known upstream issues and workarounds

## Android Via browser scrolls the page when the gallery flips

- Scope: Via for Android only (observed on Xiaomi MIX 2, WebView 119); desktop
  Chromium and Chrome-like WebViews are unaffected.
- Symptom: in Photo Journal stack mode, tapping the next/previous arrow makes Via
  retract its own toolbar, so the visible height grows by roughly 250 CSS px. When
  the article is scrolled to its end, Chromium rewrites the scroll offset to keep
  the document bottom visible, so the page visibly slides once per tap.
- Evidence (on-device probe): clicking a paragraph leaves `window.innerHeight` and
  `scrollY` unchanged; clicking the arrow changes `innerHeight` from 692 to
  ~950-1060 and `scrollY` from 1175 to ~820, while `scrollHeight` stays 1867 and
  the pile height stays constant.
- Not caused by: focus (buttons keep `preventScroll`/were temporarily removed from
  the tab order), scroll anchoring (disabled globally with no effect), image
  remounting, the pile height, or the button hit area.
- Current status: the pile keeps one fixed height, so the gallery itself no longer
  reflows. The remaining slide is the browser's own toolbar-driven scroll rewrite
  and cannot be overridden from the page without changing layout. Workarounds for
  readers: disable Via's toolbar auto-hide, or read with a browser that keeps its
  chrome.

## Next.js 16 static export on Windows

- Issue: https://github.com/vercel/next.js/issues/85374
- Pending fix: https://github.com/vercel/next.js/pull/99058
- Affected Northframe build host: Windows
- Production Linux builds are not affected.

Next.js 16 can write RSC payload files as nested paths such as
`archive/__next.archive/__PAGE__.txt`, while the browser requests
`archive/__next.archive.__PAGE__.txt`. This breaks prefetch and client navigation
even though direct HTML navigation works.

`apps/web` runs `scripts/normalize-static-export.mjs` after every `next build`.
The script has a fixture test and flattens only files beneath generated `__next.*`
directories; unrelated output is untouched. Remove the workaround after the
upstream fix is merged, released, and verified against Northframe's production
build and browser navigation tests.
