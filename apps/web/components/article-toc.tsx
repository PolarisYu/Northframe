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

/** Collapsible chapter navigation; Swiss keeps it available on desktop too. */
export function CollapsibleToc({ entries, always = false }: { entries: TocEntry[]; always?: boolean }) {
  if (entries.length === 0) return null
  return (
    <details className={`article-toc-mobile${always ? ' article-toc-mobile--always' : ''}`}>
      <summary>章节目录</summary>
      <ArticleToc entries={entries} />
    </details>
  )
}
