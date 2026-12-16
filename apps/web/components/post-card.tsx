import Link from 'next/link'
import type { PublicPost } from '@northframe/content'
import { formatDate } from '../lib/content'
import { getPostPath } from '../lib/routes'
import { previewImage } from '../lib/preview-image'
import { CARD_IMAGE_SIZES, galleryImageSrcSet } from './gallery-media'
import { PinnedBadge } from './pinned-badge'

export function PostCard({ post, index }: { post: PublicPost; index: number }) {
  const { metadata } = post
  const preview = previewImage(post)
  const srcSet = preview ? galleryImageSrcSet(preview.src) : undefined
  return (
    <article className={metadata.top > 0 ? 'post-card is-pinned' : 'post-card'}>
      {metadata.top > 0 ? <PinnedBadge /> : null}
      {preview ? (
        <div className="post-card-visual">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview.src}
            srcSet={srcSet}
            sizes={srcSet ? CARD_IMAGE_SIZES : undefined}
            alt={preview.alt}
            loading="lazy"
            decoding="async"
          />
        </div>
      ) : null}
      <div className="post-card-topline">
        <span className="post-index">{String(index + 1).padStart(2, '0')}</span>
        <span>{metadata.category}</span>
      </div>
      <h2>
        <Link href={getPostPath(metadata.slug)}>{metadata.title}</Link>
      </h2>
      <p>{metadata.summary}</p>
      <div className="post-card-footer">
        <time dateTime={metadata.publishedAt}>{formatDate(metadata.publishedAt)}</time>
        <span aria-hidden="true">↗</span>
      </div>
    </article>
  )
}
