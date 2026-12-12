export type Rgba = [number, number, number, number]
export type Rgb = [number, number, number]

export const MIN_LABEL_CONTRAST = 4.5

export function parseColor(value: string): Rgba | null {
  const match = /^rgba?\(([^)]+)\)$/.exec(value)
  if (!match) return null
  const [r, g, b, a] = (match[1] ?? '').split(',').map((part) => Number.parseFloat(part))
  if (r === undefined || g === undefined || b === undefined) return null
  if (![r, g, b].every(Number.isFinite)) return null
  return [r, g, b, a === undefined || !Number.isFinite(a) ? 1 : a]
}

/** Flatten a possibly translucent fill onto an opaque background. */
export function composite([r, g, b, alpha]: Rgba, [br, bg, bb]: Rgb): Rgb {
  const a = Math.min(1, Math.max(0, alpha))
  return [
    r * a + br * (1 - a),
    g * a + bg * (1 - a),
    b * a + bb * (1 - a),
  ]
}

export function relativeLuminance([r, g, b]: Rgb) {
  const channel = (value: number) => {
    const scaled = value / 255
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrast(first: number, second: number) {
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

/** Pick near-black or near-white for the node fill. */
export function labelColorFor(background: Rgb) {
  const luminance = relativeLuminance(background)
  const dark = relativeLuminance([20, 22, 26])
  const light = relativeLuminance([243, 243, 240])
  return contrast(luminance, dark) >= contrast(luminance, light) ? '#14161a' : '#f3f3f0'
}

/** Keep an author-defined label color when it already reads on the fill. */
export function needsRecolor(background: Rgb, current: string) {
  const parsed = parseColor(current)
  if (!parsed) return true
  const composited = composite(parsed, background)
  return contrast(relativeLuminance(background), relativeLuminance(composited)) < MIN_LABEL_CONTRAST
}
