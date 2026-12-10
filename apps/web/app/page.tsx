import Link from 'next/link'
import { getListedPosts } from '../lib/content'
import { getPostPath } from '../lib/routes'
import { PostCard } from '../components/post-card'

export default async function HomePage() {
  const posts = await getListedPosts()
  const categories = new Set(posts.map((post) => post.metadata.category))
  const [featured, ...rest] = posts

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
          <div className="metric">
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
              <p className="eyebrow">LATEST ENTRY</p>
              <h2 id="featured-heading">最近更新</h2>
            </div>
            <Link href={getPostPath(featured.metadata.slug)}>阅读全文 <span aria-hidden="true">&gt;</span></Link>
          </div>
          <Link className="featured-story" href={getPostPath(featured.metadata.slug)}>
            <div className="featured-visual" aria-hidden="true">
              <span className="visual-number">01</span>
              <span className="visual-label">NORTHFRAME / CONTENT FIRST</span>
              <span className="visual-cross">+</span>
            </div>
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
        </div>
        <div className="post-grid">
          {rest.map((post, index) => <PostCard key={post.metadata.slug} post={post} index={index + 1} />)}
        </div>
      </section>
    </>
  )
}
