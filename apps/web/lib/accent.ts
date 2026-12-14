import type { SiteSettings } from '@northframe/content/site'

type Accent = SiteSettings['appearance']

function channels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]
}

function luminance(hex: string) {
  const values = channels(hex).map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return values[0]! * 0.2126 + values[1]! * 0.7152 + values[2]! * 0.0722
}

function contrast(a: string, b: string) {
  const left = luminance(a)
  const right = luminance(b)
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05)
}

function readableInk(accent: string) {
  return contrast(accent, '#ffffff') >= contrast(accent, '#07151e') ? '#ffffff' : '#07151e'
}

function mix(accent: string, page: string, amount: number) {
  const source = channels(accent)
  const target = channels(page)
  const values = source.map((channel, index) => Math.round(channel * amount + target[index]! * (1 - amount)))
  return `#${values.map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

export function accentCssVariables(accent: Accent): Record<string, string> {
  return {
    '--site-accent-light': accent.accentColor,
    '--site-accent-dark': accent.accentColorDark,
    '--site-accent-ink-light': readableInk(accent.accentColor),
    '--site-accent-ink-dark': readableInk(accent.accentColorDark),
    '--site-accent-soft-light': accent.accentColor === '#0078d4'
      ? '#dceef9'
      : mix(accent.accentColor, '#f7f7f5', 0.16),
    '--site-accent-soft-dark': accent.accentColorDark === '#4cb5f5'
      ? '#153247'
      : mix(accent.accentColorDark, '#101010', 0.22),
  }
}
