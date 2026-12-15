import type { Metadata } from 'next'
import { siteSettings } from '../../lib/site'
import { buildPageMetadata } from '../../lib/site-metadata'

export const metadata: Metadata = buildPageMetadata(siteSettings, {
  title: '关于',
  description: 'Polari_S_tation 是一个用于长期保存项目、技术与生活记录的个人站点。',
  path: '/about/',
})

export default function AboutPage() {
  return (
    <div className="shell page-section narrow-section">
      <header className="page-header">
        <p className="eyebrow">ABOUT THIS STATION</p>
        <h1>关于</h1>
      </header>
      <div className="prose">
        <p>这里是 Polari_S_tation，一个用于长期保存项目、技术与生活记录的个人站点。</p>
        <h2>为什么重新构建博客</h2>
        <p>Northframe 把注意力放在三件事上：清晰的内容边界、可以迁移的数据，以及适合长期阅读的界面。功能数量排在它们后面。</p>
        <p>公开页面尽可能静态化；管理功能位于独立边界内；文章最终仍然是普通的 Markdown 文件。</p>
      </div>
    </div>
  )
}
