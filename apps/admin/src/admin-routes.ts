/** Hash-based admin routes. Kept free of React so the routing rules can be unit-tested. */

export const ADMIN_HASH_VIEWS = [
  'overview',
  'posts',
  'media',
  'comments',
  'settings',
  'publish',
  'backups',
  'audit',
  'stats',
  'account',
  'about',
] as const

export type AdminHashView = (typeof ADMIN_HASH_VIEWS)[number]

export type EditingTarget =
  | { kind: 'post'; slug: string }
  | { kind: 'draft'; slug: string }

const SLUG_PATTERN = '[a-z0-9][a-z0-9-]{0,79}'

export interface ParsedAdminHash {
  view: AdminHashView
  target: EditingTarget | null
}

function cleanHash(hash: string) {
  return hash.replace(/^#\/?/, '').replace(/\/+$/, '')
}

/** `#/editor` was the legacy standalone Editor Lab; it now lives in the articles view. */
export function isLegacyEditorHash(hash: string) {
  return cleanHash(hash) === 'editor'
}

export function parseAdminHash(hash: string): ParsedAdminHash {
  const cleaned = cleanHash(hash)
  if (cleaned === 'editor') return { view: 'posts', target: null }
  const editing = new RegExp(`^(posts|drafts)/(${SLUG_PATTERN})$`).exec(cleaned)
  if (editing) {
    return {
      view: 'posts',
      target: {
        kind: editing[1] === 'drafts' ? 'draft' : 'post',
        slug: editing[2]!,
      },
    }
  }
  if ((ADMIN_HASH_VIEWS as readonly string[]).includes(cleaned)) {
    return { view: cleaned as AdminHashView, target: null }
  }
  return { view: 'overview', target: null }
}

export function editingHash(target: EditingTarget) {
  return target.kind === 'draft' ? `/drafts/${target.slug}` : `/posts/${target.slug}`
}
