import type { Metadata } from 'next'
import Link from 'next/link'
import { getListedPosts } from '../lib/content'
import { getPostPath } from '../lib/routes'
import { PostCard } from '../components/post-card'
import { PinnedBadge } from '../components/pinned-badge'
import { FeaturedVisual } from '../components/featured-visual'
import { previewImage } from '../lib/preview-image'
import { siteSettings } from '../lib/site'
import { buildPageMetadata } from '../lib/site-metadata'

export const metadata: Metadata = buildPageMetadata(siteSettings, {
  title: siteSettings.identity.name,
  path: '/',
  absoluteTitle: true,
})

const HOME_SECTION_LIMIT = 12

export default async function HomePage() {
  const posts = await getListedPosts()
  const categories = new Set(posts.map((post) => post.metadata.category))
  const [featured, ...rest] = posts
  const visiblePosts = rest.slice(0, HOME_SECTION_LIMIT)
  const featuredImage = featured ? previewImage(featured) : null
  const featuredIsPinned = Boolean(featured && featured.metadata.top > 0)

  return (
    <>
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow">PERSONAL ARCHIVE / SINCE 2025</p>
          <h1>记录创造，<br />也记录过程。</h1>
          <p className="hero-description">
            硬件、软件、摄影与折腾记录。<br />不追逐信息洪流，只认真保存每一次实践。
          </p>
          <Link className="button-primary" href="/archive">进入文章归档 <span aria-hidden="true">&gt;</span></Link>
        </div>
        <div className="hero-grid" aria-label="博客内容统计">
          <div className="grid-coordinate" aria-hidden="true">N 32° / E 118°</div>
          <div className="metric metric-accent">
            <strong>{String(posts.length).padStart(2, '0')}</strong>
            <span>公开文章</span>
          </div>
          <div className="metric metric-hatched">
            <strong>{String(categories.size).padStart(2, '0')}</strong>
            <span>内容分类</span>
          </div>
          <div className="metric metric-wide">
            <span className="eyebrow">CURRENT FOCUS</span>
            <strong>BUILD / REPAIR / DOCUMENT</strong>
          </div>
        </div>
      </section>

      {featured ? (
        <section className="featured shell" aria-labelledby="featured-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{featuredIsPinned ? 'PINNED ENTRY' : 'LATEST ENTRY'}</p>
              <h2 id="featured-heading">{featuredIsPinned ? '置顶推荐' : '最近更新'}</h2>
            </div>
            <Link href={getPostPath(featured.metadata.slug)}>阅读全文 <span aria-hidden="true">&gt;</span></Link>
          </div>
          <Link
            className={featured.metadata.top > 0 ? 'featured-story is-pinned' : 'featured-story'}
            href={getPostPath(featured.metadata.slug)}
          >
            {featured.metadata.top > 0 ? <PinnedBadge /> : null}
            <FeaturedVisual image={featuredImage} />
            <div className="featured-copy">
              <span className="category-label">{featured.metadata.category}</span>
              <h3>{featured.metadata.title}</h3>
              <p>{featured.metadata.summary}</p>
              <div className="tag-row">
                {featured.metadata.tags.map((tag) => <span key={tag}>#{tag}</span>)}
              </div>
            </div>
          </Link>
        </section>
      ) : null}

      <section className="latest shell" aria-labelledby="latest-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">MORE NOTES</p>
            <h2 id="latest-heading">继续阅读</h2>
          </div>
          {rest.length > visiblePosts.length ? (
            <Link href="/archive">查看全部归档 <span aria-hidden="true">&gt;</span></Link>
          ) : null}
        </div>
        <div className="post-grid">
          {visiblePosts.map((post, index) => <PostCard key={post.metadata.slug} post={post} index={index + 1} />)}
        </div>
      </section>
    </>
  )
}
