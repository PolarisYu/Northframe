import { prepareMarkdown, type TocEntry } from '@northframe/ui/headings'

export type { TocEntry }

/** Extract the exact h2/h3 anchors used by the shared Markdown renderer. */
export function extractToc(source: string): TocEntry[] {
  return prepareMarkdown(source).toc
}
