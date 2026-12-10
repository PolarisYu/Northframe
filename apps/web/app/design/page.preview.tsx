import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { designPreviewsEnabled, templatePreviews } from '../../lib/design'

export const metadata: Metadata = { title: '版式实验室' }

export default function DesignIndexPage() {
  if (!designPreviewsEnabled) notFound()
  return (
    <div className="shell page-section design-index">
      <header className="page-header">
        <p className="eyebrow">NORTHFRAME / LAYOUT LAB</p>
        <h1>版式实验室</h1>
        <p>同一套 Metro 设计系统，针对不同的内容形态提供不同的信息密度与叙事方式。</p>
      </header>
      <div className="design-principles">
        <span>统一网格</span><span>统一交互</span><span>统一暗色模式</span><span>独立内容版式</span>
      </div>
      <div className="template-grid">
        {templatePreviews.map((template) => (
          <Link className="template-card" href={`/design/${template.slug}/`} key={template.slug}>
            <div className={`template-miniature miniature-${template.slug}`} aria-hidden="true">
              <span /><span /><span /><span />
            </div>
            <div className="template-card-copy">
              <div className="template-card-meta">{template.index} / {template.english}</div>
              <h2>{template.title}</h2>
              <p>{template.description}</p>
              <span className="template-open">打开完整预览 <span aria-hidden="true">&gt;</span></span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
