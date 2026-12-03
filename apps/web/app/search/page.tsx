import type { Metadata } from 'next'
import { getPostSummaries } from '../../lib/content'
import { SearchClient } from './search-client'

export const metadata: Metadata = { title: '搜索' }

export default async function SearchPage() {
  const posts = await getPostSummaries()
  return (
    <div className="shell page-section">
      <header className="page-header">
        <p className="eyebrow">SEARCH / PUBLIC CONTENT</p>
        <h1>搜索</h1>
        <p>只检索公开文章的标题、摘要、分类和标签。</p>
      </header>
      <SearchClient posts={posts} />
    </div>
  )
}
