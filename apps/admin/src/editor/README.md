# Northframe Vditor workbench

`Vditor 4.0.1` is the sole editor core for Northframe. Older CodeMirror and
Cherry Markdown prototypes were removed on 2026-12-16 so there is one editor
surface, one save path and one security model.

## Files

- `vditor-workbench.tsx` — Vditor integration, draft/recovery panels, local
  IndexedDB recovery, template selection and publishing transitions.
- `vditor-workbench.css` — Vditor IR/SV token and typography adaptation.
- `workbench.css` — shared workbench shell layout.
- `vditor-serialization.ts` — canonical Markdown save/export, including `<br>`
  hard-break preservation and idempotent task-list/table normalization.
- `vditor-security.ts` — preview HTML sanitization and local-image policy.
- `editor-layout.ts` — responsive single-column IR / split SV+preview selection.
- `recovery.ts`, `caret-scroll.ts`, `synthetic-document.ts` — local recovery,
  caret visibility and deterministic long-document fixtures.

## Rules

- Vditor runtime assets are staged from the pinned dependency and self-hosted;
  no CDN is permitted.
- Never save/export Vditor IR with `getValue()` alone. Use
  `serializeVditorIr()` so hard line breaks survive and task-list spacing stays
  stable.
- Keep preview sanitization (`safePreviewHtml()`), admin CSP and authenticated
  WebP upload paths intact.
- Admin tests cover serialization, sanitization, hostile Markdown, recovery
  records, layout decisions, caret scrolling and synthetic fixtures.
