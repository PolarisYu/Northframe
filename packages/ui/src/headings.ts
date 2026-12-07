import { toString } from 'mdast-util-to-string'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import type { Heading, Root } from 'mdast'
import { parseDirectives, parseGallery, type MarkdownSegment } from './directives'

export interface TocEntry {
  id: string
  text: string
  level: 2 | 3
}

export interface DocumentHeading extends TocEntry {
  /** One-based source line inside its Markdown fragment. */
  line: number
}

export interface PreparedMarkdown {
  segments: MarkdownSegment[]
  /** Heading metadata aligned with `segments`. */
  headings: DocumentHeading[][]
  toc: TocEntry[]
}

const markdownParser = unified().use(remarkParse).use(remarkGfm)

/** Heading slug shared by the renderer and the TOC extractor. */
export function slugifyHeading(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[`*_~[\](){}<>]/g, '')
    .replace(/[^\p{Letter}\p{Number}\p{Script=Han}-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Allocate readable, document-wide unique IDs. Checking the final candidate
 * also handles collisions such as `A`, `A-2`, `A` without creating a duplicate
 * `a-2`, and gives symbol-only headings a stable `section` fallback.
 */
function createHeadingIdAllocator() {
  const used = new Set<string>()
  return (text: string) => {
    const base = slugifyHeading(text) || 'section'
    let id = base
    let suffix = 2
    while (used.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    used.add(id)
    return id
  }
}

/** Parse headings with the same CommonMark/GFM grammar used by the renderer. */
export function fragmentHeadings(
  source: string,
  allocateId: (text: string) => string = createHeadingIdAllocator(),
): DocumentHeading[] {
  const tree = markdownParser.parse(source) as Root
  const headings: DocumentHeading[] = []
  visit(tree, 'heading', (node: Heading) => {
    if (node.depth !== 2 && node.depth !== 3) return
    // Raw HTML tags are formatting, not heading text; entities and inline
    // Markdown have already been decoded by the Markdown parser.
    const text = toString(node, { includeHtml: false }).trim()
    headings.push({
      id: allocateId(text),
      text,
      level: node.depth,
      line: node.position?.start.line ?? 0,
    })
  })
  return headings
}

/**
 * Parse the article once for directive segmentation and assign heading IDs in
 * final render order. The same prepared result drives both the TOC and the
 * per-fragment renderer, so separate directive bodies cannot reset slug state.
 */
export function prepareMarkdown(source: string): PreparedMarkdown {
  const segments = parseDirectives(source)
  const allocateId = createHeadingIdAllocator()
  const headings = segments.map((segment) => {
    if (segment.kind === 'markdown') return fragmentHeadings(segment.content, allocateId)
    // Non-empty gallery lines are image records. An empty gallery renders its
    // fallback as Markdown, so its headings must join the same ID space.
    if (segment.name !== 'gallery' || parseGallery(segment.content).length === 0) {
      return fragmentHeadings(segment.content, allocateId)
    }
    return []
  })
  return {
    segments,
    headings,
    toc: headings.flat().map(({ id, text, level }) => ({ id, text, level })),
  }
}
