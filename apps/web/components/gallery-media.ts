/** Keep the same selected resource in grid and stack to avoid another decode. */
export const GALLERY_IMAGE_SIZES = '(max-width: 640px) calc(100vw - 34px), 620px'

/** Home/archive preview cards are roughly half the content column. */
export const CARD_IMAGE_SIZES = '(max-width: 640px) calc(100vw - 48px), 400px'

/** Gallery-only derivatives generated beside public WebP media. */
export function galleryImageSrcSet(src: string) {
  if (!src.startsWith('/media/') || !src.toLowerCase().endsWith('.webp') || src.includes('.gallery-')) return undefined
  const base = src.slice(0, -5)
  return `${base}.gallery-960.webp 960w, ${base}.gallery-1600.webp 1600w`
}
