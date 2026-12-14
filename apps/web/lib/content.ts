import path from 'node:path'
import { cache } from 'react'
import { loadPublicPosts, publicPostSummaries } from '@northframe/content'

export { site } from './site'

const publicContentRoot = path.resolve(
  process.env.NORTHFRAME_PUBLIC_CONTENT_ROOT ??
    path.join(process.cwd(), '..', '..', 'examples', 'content', 'public'),
)

export const getPosts = cache(async () => loadPublicPosts(publicContentRoot))

export async function getListedPosts() {
  const posts = await getPosts()
  return posts.filter((post) => post.metadata.visibility === 'public')
}

export async function getPostSummaries() {
  return publicPostSummaries(await getPosts())
}

export async function getPost(slug: string) {
  const posts = await getPosts()
  return posts.find((post) => post.metadata.slug === slug)
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(value))
}
