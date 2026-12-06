import type { TocEntry } from '../lib/toc'

/** Sticky in-page chapter navigation. Plain anchors; no JS required. */
export function ArticleToc({ entries }: { entries: TocEntry[] }) {
  if (entries.length === 0) return null
  return (
    <nav className="article-toc" aria-label="章节目录">
      <span className="article-toc-label">CONTENTS</span>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id} data-level={entry.level}>
            <a href={`#${entry.id}`}>{entry.text}</a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** On narrow screens the TOC collapses into a disclosure above the article. */
export function MobileToc({ entries }: { entries: TocEntry[] }) {
  if (entries.length === 0) return null
  return (
    <details className="article-toc-mobile">
      <summary>章节目录</summary>
      <ArticleToc entries={entries} />
    </details>
  )
}
