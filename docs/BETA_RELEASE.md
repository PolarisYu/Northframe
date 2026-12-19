# Northframe beta release — v0.1.0-beta.3

Status: **prepared for the third public beta release (2026-12-19).**
Version `0.1.0-beta.3`; the release notes below are the source for the tag and
GitHub prerelease.

## Highlights since v0.1.0-beta.2

### Optional Pixel Macintosh dynamic background

- **Public dynamic-background interface** in `packages/content/src/site.ts`
  (`dynamicBackground` in `content/site.yaml`): `enabled`, built-in preset
  `pixel-macintosh`, `palette` (`grey` / `blue` / `mint` / `rose`), `defaultOn`,
  and `toggle.variant` (`macintosh` / `keycap` / `terminal` / `minimal`) plus
  `toggle.label`. Missing sections default to the built-in preset for legacy
  files; the strict schema rejects unknown fields and values. Admin
  **设置 → 动态背景** edits the same interface with a change preview and diff
  labels; the toggle position stays fixed.
- **Built-in Pixel Macintosh preset**: lazy-loaded, self-contained engine in
  `apps/web/components/dynamic-background/` with 54 MIT-licensed Pixelarticons
  (attribution in `THIRD_PARTY_NOTICES.md`). Tilted icon wall plus four animated
  simulated windows (FILES, EDITOR + TERMINAL, POST.MD, PUBLISH), slow camera
  pan, mouse parallax, live theme observer and a self-hosted lazy chunk with no
  external requests and unchanged public CSP.
- **44×44 pixel Macintosh toggle** (default `macintosh` variant, same footprint
  as the back-to-top button): powered-on CRT shows `^_^` with a green LED,
  power-off plays a CRT collapse to a dark screen, power-on replays a short
  warm-up, and `label` is used as tooltip/accessible name; optional captioned
  `keycap` / `terminal` / `minimal` variants remain available.
- **Home-only, opt-in behavior**: automatic opening is limited to `/`; leaving
  home (or moving between non-home pages) closes the layer with the same
  left-to-right pixel dissolve used for scene switches (`pixelFadeOut()`), while
  returning home restores the remembered preference. A manual toggle click on
  an inner page can reopen it. Visitor preference lives in `localStorage`
  (`nf-dynamic-bg`).
- **Theme-aware and readable**: scene background always matches the current
  `--page` colour in light and dark themes and switches automatically with the
  theme/system setting. Both themes use a content-weighted radial page-colour
  scrim (stronger over the reading area, livelier corners/edges; gentler wash
  in dark mode) so thin and small type stays legible. `prefers-reduced-motion`
  renders a static frame; wide desktop only (`>=1024px`), narrow/mobile stays
  off pending later verification. Details: `docs/DYNAMIC_BACKGROUND.md`.
- **Homepage diagonal accents and directional motion**: slanted accent caps on
  the hero grid, home section rules and footer; corner hatch slices in the
  metric cells; diagonal arrow nudges for “阅读全文” links and post-card footer
  arrows; diagonal sheen and arrow nudge on primary-button hover/focus. Body
  text, cards and navigation stay orthographic; reduced motion hides the sheen
  and disables arrow nudges. Documented in `docs/DESIGN_SYSTEM.md`.

### Routing scroll fix

- `<html data-scroll-behavior="smooth">` is now emitted by the root layout so
  Next.js temporarily disables CSS smooth scrolling while resetting scroll on
  route transitions. Previously, navigating from the top of a long home page
  into an article could animate the viewport all the way to the bottom.
  Regression test added in `apps/web/test/scroll-state.test.tsx`.

### Verification

- `npm run typecheck` — pass
- `npm test` — **295/295** pass (root 2, admin 57, service 129, web 92,
  content 15), including dynamic-background preference/eligibility/home-path
  tests, Macintosh toggle power-effect styles, both-theme scrim coverage and
  the smooth-scroll route attribute guard.
- `npm run test:production-build` — pass (production static build, public
  artifact isolation scan and design-preview exclusion).
- Browser checks on the local build and staging: home-only dynamic background,
  manual reopen on an article, pixel-dissolve close on navigation, live
  light/dark scrims, 1023px hidden / 1024px enabled behavior, reduced-motion
  static frame, route navigation scroll staying at `y=0`, homepage diagonal
  accents and hover/focus feedback, plus 390×844 / 768×1024 responsive checks.
- Test station rebuilt with beta.3 source and republished through the admin
  publish API: release `7fbf43057b34` (739 files, previous `a72b3f918121`);
  `https://northframe.polaristation.fun/api/v1/health` returns
  `0.1.0-beta.3`; public home and admin hosts return 200; VanBlog
  (`https://blog.polaristation.fun`) remains HTTP 200 and untouched.

## Not included / known limitations

- **MCP is default-off**: it ships the code and console management UI, but
  `NORTHFRAME_MCP_ENABLED=false` unless explicitly configured with
  `NORTHFRAME_MCP_TOKEN_PEPPER` and an allowed MCP/admin hostname. Comment
  moderation and stats MCP tools remain optional follow-ups.
- The existing VanBlog instance remains the production blog; final DNS/Caddy
  cutover requires separate owner approval and a rehearsal window.
- No zero-downtime deployment or multi-host orchestration yet.
- Scheduled backups, retention/offsite automation and a disposable-host restore
  drill remain follow-up work.
- The dynamic background's narrow/mobile experience remains disabled pending
  separate verification; reduced motion intentionally renders a static frame.
- Private runtime pages use a dedicated lightweight shell rather than full
  template parity.
- Single-administrator authentication only; multi-user RBAC, MFA and recovery
  codes are not implemented in beta. Lightweight guest-author collaboration is
  planned in `docs/ROADMAP.md` Phase 4.7, not included in this beta.
- Restoring a backup that includes SQLite requires a service restart; mutations
  are rejected with 503 until then; static output must be republished after a
  restore.
- Real-device Chinese IME/keyboard and sustained typing checks on iOS/Android
  remain follow-up validation for the Vditor editor.
- Upstream low-severity markdown/math dependency advisories remain tracked for
  dependency review.

## Quick start

```sh
npm ci
npm run dev
```

See `README.md` / `README_EN.md` for screenshots and the feature tour, and
`docs/DEPLOYMENT.md`, `docs/ADMIN.md`, `docs/MEDIA.md`, `docs/TEMPLATES.md`,
`docs/MCP.md`, `docs/DYNAMIC_BACKGROUND.md` and `docs/ROADMAP.md` for details.
