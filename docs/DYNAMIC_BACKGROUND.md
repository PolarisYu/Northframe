# Dynamic backgrounds

Status: built-in public-site feature implemented on `dev`; wide desktop only
(`>= 1024px`). Narrow/mobile verification is intentionally deferred.

## What ships

The first built-in preset is **Pixel Macintosh** (`pixel-macintosh`): a tilted
field of Pixelarticons 24×24 icons with four small animated classic-Macintosh
windows (FILES, EDITOR + TERMINAL, POST.MD, PUBLISH) that advance on their own
with a slow camera pan and mouse parallax. It is an optional page background:
page content, header and footer stay above it and interactive foreground
controls are never covered by the canvas (`pointer-events: none`).

- The scene background is always the current page background colour (`--page`,
  `#f7f7f5` light / `#101010` dark), and its ink palette switches automatically
  when the site theme changes (theme button, stored preference or system
  `prefers-color-scheme`). A light same-colour veil softens the pixel ink so
  foreground text remains readable.
- The engine is lazy-loaded only after the visitor turns the background on (or
  when `defaultOn: true` is configured and the viewport is wide). The initial
  public page bundle stays unchanged.
- The visitor's choice is stored in `localStorage` under `nf-dynamic-bg`
  (`on` / `off`). Clearing storage falls back to the build-time default.
- `prefers-reduced-motion: reduce` renders one static frame and never starts
  the animation loop.
- `@media (max-width: 1023px)` hides the toggle and the engine refuses to mount
  on narrow viewports; the normal page background is used there.

## Settings interface (`content/site.yaml`)

The schema lives in `packages/content/src/site.ts` as `dynamicBackgroundSchema`
and is edited from the admin **设置 → 动态背景** section. Existing `site.yaml`
files without this section remain valid and receive the built-in defaults.

```yaml
dynamicBackground:
  enabled: true            # feature switch; false hides the key and loads nothing
  preset: "pixel-macintosh" # built-in preset id (enum DYNAMIC_BACKGROUND_PRESETS)
  palette: "grey"          # grey | blue | mint | rose (ink/accent scheme)
  defaultOn: false         # first-visit default; visitor choice is remembered locally
  toggle:
    variant: "macintosh"   # macintosh (default) | keycap | terminal | minimal
    label: "PIXEL BG"      # 1–24 chars; tooltip/accessible name for macintosh, caption otherwise
```

The toggle's **position is fixed** at the bottom-right of the public viewport,
above the back-to-top button; `variant` and `label` only change its appearance
and caption. The default `macintosh` variant is a 44×44 pixel-art compact
Macintosh (same footprint as the back-to-top button): the powered-on screen
shows a `^_^` face and lit LED, switching off collapses the CRT to a dark
black screen, and switching on replays a brief power-on warm-up. `label` is
used as the tooltip/accessible name there because the button is icon-only.
Unknown fields and values are rejected by the strict Zod schema.

## Built-in preset registry

`apps/web/components/dynamic-background/presets.ts` maps each schema preset id
to a lazy loader. The Pixel Macintosh engine is
`apps/web/components/dynamic-background/pixel-macintosh.js` (with typed
declaration `pixel-macintosh.d.ts` and MIT Pixelarticons data in
`pixel-icons.js`). To add another built-in case:

1. Add the id to `DYNAMIC_BACKGROUND_PRESETS` in `packages/content/src/site.ts`.
2. Add a lazy loader entry in `apps/web/components/dynamic-background/presets.ts`.
3. Add the admin label in `apps/admin/src/settings-panel.tsx` if needed.
4. Keep the same engine contract: mount into a container, return `{ destroy() }`,
   accept `{ palette, reducedMotion }`, paint the page's `--page` background and
   react to `data-theme` / `prefers-color-scheme` changes.

The current preset is also listed in `apps/admin/src/settings-panel.tsx`; no
runtime database or remote configuration is involved.

## Verification notes

- Local/browser checks cover toggle on/off, persistence, `1023px` hidden /
  `1024px` enabled, live light↔dark scene background matching (`rgb(247,247,245)`
  and `rgb(16,16,16)`), reduced-motion static rendering, and no console errors.
- Production build keeps the public CSP unchanged (`script-src 'self'`); the
  engine ships as a normal self-hosted lazy chunk, with no external requests.
- Private-article runtime pages (`apps/service/src/private.ts`) keep their
  existing shell and are not connected to `dynamicBackground` in this phase.
