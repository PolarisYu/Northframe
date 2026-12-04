export function safePreviewHtml(html: string) {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const source = /\bsrc="([^"]*)"/i.exec(tag)?.[1] ?? ''
    if (source.startsWith('/') || source.startsWith('data:image/')) return tag
    return tag.replace(/\bsrc="[^"]*"/i, 'src=""')
  })
}
