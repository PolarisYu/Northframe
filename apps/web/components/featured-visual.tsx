import type { PreviewImage } from '../lib/preview-image'
import { galleryImageSrcSet } from './gallery-media'

const FEATURED_IMAGE_SIZES = '(max-width: 900px) 100vw, 55vw'

/**
 * The "latest entry" visual. A post with a usable cover shows the photo; without
 * one the original Metro grid graphic stays, so no page loses its look.
 */
export function FeaturedVisual({ image }: { image: PreviewImage | null }) {
  if (!image) {
    return (
      <div className="featured-visual" aria-hidden="true">
        <span className="visual-number">01</span>
        <span className="visual-label">NORTHFRAME / CONTENT FIRST</span>
        <span className="visual-cross">+</span>
      </div>
    )
  }
  const srcSet = galleryImageSrcSet(image.src)
  return (
    <div className="featured-visual has-cover" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.src}
        srcSet={srcSet}
        sizes={srcSet ? FEATURED_IMAGE_SIZES : undefined}
        alt=""
        fetchPriority="high"
        decoding="async"
      />
      <span className="visual-index">01</span>
    </div>
  )
}
