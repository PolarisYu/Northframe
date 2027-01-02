# Northframe design system and UI consistency rules

Northframe is a single product, not a collection of independently themed plugins.
Every public page, admin workspace, dialog, toolbar, status, and content template
must look and behave as part of the same system.

## 1. Single source of visual truth

`packages/ui/src/tokens.css` is the only source for:

- foreground/background/surface colors
- accent, success, danger, and muted colors
- font families and font roles
- spacing units and content widths
- border colors and strengths
- motion durations and reduced-motion behavior
- corner radius (`--radius: 0`)

New components may compose these tokens but may not introduce their own palette,
font stack, corner radius, shadows, or ad-hoc spacing systems. Exceptions require
a documented accessibility or rendering reason, not personal preference.

## 2. Shared visual grammar

- Square corners for cards, buttons, inputs, dialogs, menus, code blocks, and images.
- Code blocks keep the dark `--code-*` chrome in both themes; language logos are
  borderless 16px inline SVG icons adapted from OpenCode's MIT-licensed
  file-type set (`packages/ui/src/language-icons.ts`, attribution in
  `THIRD_PARTY_NOTICES.md`) with a monochrome code fallback for unknown
  languages (a documented content-identity exception, like syntax tokens).
- The optional Pixel Macintosh dynamic background is a documented
  content-identity exception: its pixel-art ink palette (including the retro
  keycap toggle and the keycap's pressed shadow) is self-contained, while its
  scene background always matches the page's `--page` token and switches with
  the light/dark theme. Both themes use a content-weighted `--page` scrim
  that washes the reading area more strongly than the outer margins so
  thin/small type stays readable without flattening the whole wallpaper (the
  dark theme uses a gentler wash). Automatic display is home-only; leaving home
  closes the background with the same pixel dissolve used for page switches,
  and the fixed toggle can reopen it manually. The default
  toggle is a 44×44 pixel-art Macintosh
  (matching the back-to-top footprint) whose CRT shows `^_^` when powered on
  and plays a short boot/shutdown collapse when toggled; alternative variants
  (`keycap`/`terminal`/`minimal`) and caption remain configurable, position is
  fixed. See `docs/DYNAMIC_BACKGROUND.md`.
- Thin neutral borders and clear grid lines; no diffuse drop shadows.
- One primary accent. Status colors are reserved for status, not decoration.
- `Segoe UI Variable`/`Segoe UI` + `Noto Sans SC` system stack for UI text.
- `Cascadia Code`/approved monospace stack for source, code, metadata, and data.
- Spacing uses the 4/8px grid and existing `--space-*` tokens.
- SVG icons use one consistent outline/fill family. No emoji as toolbar icons.
- Motion is short and functional: translate, wipe, or fade; no spring/bounce.
- Diagonal accents are decorative only: corner hatch slices in metric cells,
  diagonal arrow nudges and the primary-button hover sheen. Home rule accents
  (hero grid, home section rules, footer) reuse the Metro article h2 split-line
  style: a straight 44×3 px accent directly beneath the left edge of the 1px
  rule. Body text, cards, inputs and navigation stay orthographic and
  square-cornered; under `prefers-reduced-motion` the sheen is hidden and arrow
  nudges are disabled.
- Narrow admin screens keep short labels, counts, and action buttons on one
  line; reduce or hide optional header chrome and stack heading actions instead
  of letting words break mid-label.
- Theme changes use a 300ms root crossfade with named gallery snapshots disabled;
  disclosure content and long code blocks animate height/opacity over about
  200ms with a rotating chevron; lazy photos fade in after load with a small
  stack stagger.
- Every interaction has visible keyboard focus and reduced-motion behavior.
  `prefers-reduced-motion` disables View Transitions, fades and disclosure motion.

## 3. Layout roles, not page-specific inventions

Use the same layout roles across admin and public tools:

1. **App bar** — identity, navigation, account, and global actions
2. **Workspace bar** — document title, save/publish state, view actions
3. **Navigation panel** — collapsible documents/categories
4. **Primary workspace** — editor or reading content; dominant visual area
5. **Context panel** — outline, metadata, or settings; optional/collapsible
6. **Status bar** — compact revision/save/sync/conflict information
7. **Dialog/drawer** — shared modal behavior, focus, and mobile presentation

Authoring tools do not use a marketing-style hero or large status cards. The
workspace must occupy most of the viewport. Public content templates may change
information density and editorial rhythm but must retain the same app shell,
navigation, tokens, focus, motion, and image interactions.

## 4. Editor integration rules

Northframe Editor supplies editing behavior, not an independent visual identity.
The standalone `@northframe/editor` package exposes host-injectable adapters and
`--nfe-*` tokens; the admin adapter maps those onto Northframe design tokens.

Required mappings:

- Toolbars, editor surfaces, previews, sidebars, dialogs, menus, popovers, form
  controls, tables, code blocks, and mobile controls use Northframe tokens.
- Editor controls use the shared radius and interactive sizing. Touch targets
  are at least 44 CSS pixels on mobile; safe-area insets are preserved.
- The preview uses the public article template shell (`@northframe/article-view`)
  and public `nf-prose-preview` styles, with no container-query breakpoints that
  diverge from the published page.
- External CDN JavaScript, fonts, icons, themes, and tracking are forbidden.
  Required assets are self-hosted or imported through the build.
- Keep `@northframe/editor` as the only editor core. Legacy Vditor, Cherry
  Markdown and CodeMirror wrappers and dependencies have been removed; do not
  reintroduce a second editor surface or fallback bundle.

## 5. Typography and content templates

Metro Technical, Editorial Serif, Swiss Research, Photo Journal, and Project Log
may use different typefaces and layout density, but they share:

- color tokens, rules, borders, focus, motion, and dark mode
- navigation, metadata, figure captions, galleries, and status presentation
- a heading hierarchy clearly separated from body text: h2 section rule with an
  accent segment, h3 accent bar, h4 diamond, h5 triangle, h6 mono label, and an
  ornamental `hr`; templates may restyle these markers but not collapse the levels
- code/table/figure accessibility and mobile behavior
- licensed self-hosted font assets and consistent fallback stacks

A new template requires a dedicated `/design/<template>/` preview with the same
representative content fixtures. It is not accepted from a single screenshot.

## 6. Consistency review checklist

Every new UI feature or third-party component must pass:

- desktop and narrow-screen screenshots with no page-level horizontal overflow
- light, dark, and forced-colors checks
- keyboard focus, touch-target, and reduced-motion checks
- radius, border, spacing, font, icon, and status-color token audit
- no external CDN/tracking/font requests
- no duplicate modal, toolbar, tooltip, or status interaction patterns
- no hardcoded one-off theme unless a documented rendering constraint exists
- public preview and production output use the same editorial tokens

If any panel looks like it belongs to another product, the feature is not complete.

## 7. Current editor decision

**`@northframe/editor` is the sole editor core** in the admin console for the
unified article editor (published articles and server drafts; the former Editor
Lab page was removed on 2026-12-24): single-column inline instant block
editing on mobile (no card/confirm step), source + public-template preview split
on wide screens (soft-wrapped source, no preview TOC rail), with Northframe
tokens, the shared `@northframe/article-view` template shell, sanitized Markdown
rendering, anchor-based scroll sync and IndexedDB recovery.

Earlier Vditor, Cherry Markdown and CodeMirror wrappers were evaluation history
and have been removed along with their runtime assets and dependencies. Future
editor work stays in the standalone `PolarisYu/Northframe-Editor` repository
(linked as the `packages/editor` submodule) with adapter boundaries and must not
bypass sanitization, revision safety, offline recovery, or Markdown
source-of-truth requirements. Real-device Chinese IME/keyboard and sustained
typing checks remain follow-up validation items.
