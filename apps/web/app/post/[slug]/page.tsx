import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPost, getPosts, formatDate } from '../../../lib/content'
import { getPostPath } from '../../../lib/routes'
import { Markdown } from '../../../components/markdown'
import { ViewCounter } from '../../../components/view-counter'

export const dynamicParams = false

export async function generateStaticParams() {
  const posts = await getPosts()
  return posts.map((post) => ({ slug: post.metadata.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) return {}
  return {
    title: post.metadata.title,
    description: post.metadata.summary,
    alternates: { canonical: getPostPath(slug) },
    openGraph: {
      type: 'article',
      title: post.metadata.title,
      description: post.metadata.summary,
      publishedTime: post.metadata.publishedAt,
      modifiedTime: post.metadata.updatedAt,
      tags: post.metadata.tags,
    },
    robots: post.metadata.visibility === 'unlisted' ? { index: false, follow: true } : undefined,
  }
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) notFound()
  const { metadata } = post

  return (
    <div className="shell page-section">
      <header className="article-header">
        <Link className="text-action" href="/archive">← 返回归档</Link>
        <h1>{metadata.title}</h1>
        <p>{metadata.summary}</p>
        <div className="article-meta">
          <time dateTime={metadata.publishedAt}>发布于 {formatDate(metadata.publishedAt)}</time>
          <span>{metadata.category}</span>
          <ViewCounter slug={metadata.slug} />
        </div>
      </header>
      <div className="article-layout">
        <aside className="article-aside" aria-label="文章信息">
          <div className="article-aside-inner">
            <span>FILED UNDER</span>
            <p>{metadata.category}</p>
            <span>TAGS</span>
            <p>{metadata.tags.length > 0 ? metadata.tags.map((tag) => `#${tag}`).join(' / ') : '无标签'}</p>
          </div>
        </aside>
        <Markdown>{post.content}</Markdown>
      </div>
    </div>
  )
}
