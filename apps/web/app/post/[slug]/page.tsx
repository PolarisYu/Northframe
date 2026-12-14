import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPost, getPosts } from '../../../lib/content'
import { site, siteSettings } from '../../../lib/site'
import { getPostPath } from '../../../lib/routes'
import { ArticleTemplate } from '../../../components/article-templates'
import { Comments } from '../../../components/comments'

export const dynamicParams = false

export async function generateStaticParams() {
  const posts = await getPosts()
  return posts.map((post) => ({ slug: post.metadata.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) return {}
  const image = post.metadata.cover || siteSettings.seo.image || null
  return {
    title: post.metadata.title,
    description: post.metadata.summary,
    alternates: { canonical: getPostPath(slug) },
    openGraph: {
      type: 'article',
      url: getPostPath(slug),
      siteName: site.name,
      title: post.metadata.title,
      description: post.metadata.summary,
      images: image ? [image] : undefined,
      publishedTime: post.metadata.publishedAt,
      modifiedTime: post.metadata.updatedAt,
      tags: post.metadata.tags,
    },
    twitter: image ? {
      card: 'summary_large_image',
      title: post.metadata.title,
      description: post.metadata.summary,
      images: [image],
    } : undefined,
    robots: post.metadata.visibility === 'unlisted' ? { index: false, follow: true } : undefined,
  }
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) notFound()

  // Layout is chosen per article from front matter (`template:`), defaulting to
  // the Metro technical template.
  return (
    <>
      <ArticleTemplate metadata={post.metadata} content={post.content} />
      <Comments page={post.metadata.slug} />
    </>
  )
}
