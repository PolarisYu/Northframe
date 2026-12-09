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
- Thin neutral borders and clear grid lines; no diffuse drop shadows.
- One primary accent. Status colors are reserved for status, not decoration.
- `Segoe UI Variable`/`Segoe UI` + `Noto Sans SC` system stack for UI text.
- `Cascadia Code`/approved monospace stack for source, code, metadata, and data.
- Spacing uses the 4/8px grid and existing `--space-*` tokens.
- SVG icons use one consistent outline/fill family. No emoji as toolbar icons.
- Motion is short and functional: translate, wipe, or fade; no spring/bounce.
- Theme changes use a 300ms root crossfade with named gallery snapshots disabled;
  disclosure content animates height/opacity over about 200ms; lazy photos fade
  in after load with a small stack stagger.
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

## 4. Cherry Markdown integration rules

Cherry supplies editing behavior, not an independent visual identity.

Required mappings:

- Toolbars, editor, preview, sidebars, dialogs, menus, popovers, form controls,
  tables, code blocks, and mobile accessory controls use Northframe tokens.
- Cherry SVG icons keep their geometry but use currentColor/Northframe icon color.
- Cherry controls use the shared radius and interactive sizing. Touch targets are
  at least 44 CSS pixels on mobile; safe-area insets are preserved.
- Internal Cherry themes are not mixed arbitrarily. Northframe owns the theme.
- Plugin-specific logos, promotional panels, unrelated links, and decorative color
  schemes are removed unless explicitly approved as product content.
- External CDN JavaScript, fonts, icons, themes, and tracking are forbidden.
  Required assets are self-hosted or imported through the build.

Do not restyle individual features into unrelated custom components when Cherry
already provides an accessible equivalent. Customize through configuration and a
single scoped theme adapter whenever possible.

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

Cherry Markdown 0.11.14 is the current integrated workbench core. Desktop light
and dark themes, KaTeX, Mermaid, sanitization, typography parity and no-CDN checks
have passed local browser acceptance.

The owner subsequently identified Typora-style Instant Rendering as a higher
editor priority, especially for mobile. Cherry Core does not provide true line-level
IR. Vditor `ir` mode does, and a Vditor 4.0.1 prototype is now integrated on `dev`
inside the same workbench shell with Northframe tokens and self-hosted assets.

It is not yet accepted. Source round-trip, real-device Chinese IME/keyboard,
remote-media policy, long-document typing performance and final Cherry removal
remain blocking. If it passes, Vditor replaces Cherry rather than becoming a second
visual language. Neither editor may bypass sanitization, revision safety, offline
recovery, or Markdown source-of-truth requirements.
