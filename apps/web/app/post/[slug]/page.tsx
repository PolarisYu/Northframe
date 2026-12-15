import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPost, getPosts } from '../../../lib/content'
import { site, siteSettings } from '../../../lib/site'
import { buildPostMetadata } from '../../../lib/site-metadata'
import { buildPostJsonLd } from '../../../lib/structured-data'
import { ArticleTemplate } from '../../../components/article-templates'
import { Comments } from '../../../components/comments'
import { JsonLd } from '../../../components/json-ld'

export const dynamicParams = false

export async function generateStaticParams() {
  const posts = await getPosts()
  return posts.map((post) => ({ slug: post.metadata.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) return {}
  return buildPostMetadata(siteSettings, post.metadata)
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const post = await getPost(slug)
  if (!post) notFound()

  // Layout is chosen per article from front matter (`template:`), defaulting to
  // the Metro technical template.
  return (
    <>
      <JsonLd data={buildPostJsonLd(post.metadata, siteSettings, site.url)} />
      <ArticleTemplate metadata={post.metadata} content={post.content} />
      <Comments page={post.metadata.slug} />
    </>
  )
}
