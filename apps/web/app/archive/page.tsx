import type { Metadata } from 'next'
import { getListedPosts } from '../../lib/content'
import { PostCard } from '../../components/post-card'

export const metadata: Metadata = { title: '文章归档' }

export default async function ArchivePage() {
  const posts = await getListedPosts()
  return (
    <div className="shell page-section">
      <header className="page-header">
        <p className="eyebrow">ARCHIVE / ALL ENTRIES</p>
        <h1>文章归档</h1>
        <p>按时间保存的项目、经验与生活切片。</p>
      </header>
      <div className="archive-rule"><span>{posts.length} ENTRIES</span></div>
      <div className="post-grid">
        {posts.map((post, index) => <PostCard key={post.metadata.slug} post={post} index={index} />)}
      </div>
    </div>
  )
}
