import { prepareMarkdown, slugifyHeading } from '@northframe/ui/headings'
import {
  collectPreviewTocCore,
  type PreviewTocBlock,
  type PreviewTocCache,
  type PreviewTocDigest,
} from './preview-toc-core'

export type { PreviewTocBlock, PreviewTocCache } from './preview-toc-core'

function extractBlockHeadings(markdown: string): PreviewTocDigest[] {
  return prepareMarkdown(markdown).toc.map((entry) => ({
    text: entry.text,
    level: entry.level,
  }))
}

/**
 * Build the editor preview TOC block by block using the same parser/slug rules
 * as the public renderer. Heading IDs are allocated in document order.
 */
export function collectPreviewToc(
  blocks: readonly PreviewTocBlock[],
  cache: PreviewTocCache = new Map(),
) {
  return collectPreviewTocCore(blocks, cache, {
    extract: extractBlockHeadings,
    slugify: slugifyHeading,
  })
}
