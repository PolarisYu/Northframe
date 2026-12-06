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

/** Flatten react-markdown children into plain text for slug generation. */
export function textOf(node: unknown): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && node !== null && 'props' in node) {
    const props = (node as { props?: { children?: unknown } }).props
    return textOf(props?.children)
  }
  return ''
}
