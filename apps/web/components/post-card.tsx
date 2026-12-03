import Link from 'next/link'
import type { PublicPost } from '@northframe/content'
import { formatDate } from '../lib/content'
import { getPostPath } from '../lib/routes'

export function PostCard({ post, index }: { post: PublicPost; index: number }) {
  const { metadata } = post
  return (
    <article className="post-card">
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
