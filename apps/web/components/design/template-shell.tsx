import Link from 'next/link'
import type { ReactNode } from 'react'
import { templatePreviews } from '../../lib/design'

interface TemplateShellProps {
  template: (typeof templatePreviews)[number]
  children: ReactNode
}

export function TemplateShell({ template, children }: TemplateShellProps) {
  return (
    <div className={`design-preview template-${template.slug}`} data-template={template.slug}>
      <div className="design-switcher shell">
        <Link href="/design/"><span aria-hidden="true">&lt;</span> 模板总览</Link>
        <nav aria-label="切换版式">
          {templatePreviews.map((item) => (
            <Link key={item.slug} href={`/design/${item.slug}/`} aria-current={item.slug === template.slug ? 'page' : undefined}>
              {item.index}
            </Link>
          ))}
        </nav>
      </div>
      <header className="design-title shell">
        <p className="eyebrow">TEMPLATE {template.index} / {template.english}</p>
        <h1>{template.title}</h1>
        <p>{template.description}</p>
      </header>
      {children}
      <footer className="design-footnote shell">
        <span>LOCAL LAYOUT PREVIEW</span>
        <span>共享导航 / 网格 / 色彩 / 暗色模式 / 动效</span>
      </footer>
    </div>
  )
}
