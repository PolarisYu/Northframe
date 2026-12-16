/** Only explicit HTTPS website links may become clickable in the console. */
export function safeCommentWebsite(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}
