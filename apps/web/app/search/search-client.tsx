'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { getPostPath } from '../../lib/routes'

interface PostSummary {
  slug: string
  title: string
  summary: string
  publishedAt: string
  category: string
  tags: string[]
}

export function SearchClient({ posts }: { posts: PostSummary[] }) {
  const [query, setQuery] = useState('')
  const results = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('zh-CN')
    if (!normalized) return posts
    return posts.filter((post) =>
      [post.title, post.summary, post.category, ...post.tags]
        .join('\n')
        .toLocaleLowerCase('zh-CN')
        .includes(normalized),
    )
  }, [posts, query])

  return (
    <>
      <label className="search-panel">
        <span className="sr-only">搜索公开文章</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value.slice(0, 100))}
          placeholder="输入标题、标签或关键词…"
          autoFocus
        />
        <span className="search-count" aria-live="polite" key={results.length}>{results.length} 篇</span>
      </label>
      <div className="search-results">
        {results.map((post) => (
          <Link className="search-result" href={getPostPath(post.slug)} key={post.slug}>
            <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
            <div>
              <h2>{post.title}</h2>
              <p>{post.summary}</p>
            </div>
            <span>{post.category}</span>
          </Link>
        ))}
        {results.length === 0 ? <p className="muted search-empty">没有找到匹配的公开文章。</p> : null}
      </div>
    </>
  )
}
