import type { Metadata } from 'next'
import { TimestampTool } from './timestamp-tool'
import { siteSettings } from '../../../lib/site'
import { buildPageMetadata } from '../../../lib/site-metadata'

export const metadata: Metadata = buildPageMetadata(siteSettings, {
  title: '计算工具',
  description: '代码维护的独立工具页面。计算在浏览器本地完成，不上传输入内容。',
  path: '/c/tools/',
})

export default function ToolsPage() {
  return (
    <div className="shell page-section">
      <header className="page-header">
        <p className="eyebrow">CUSTOM / TOOLS</p>
        <h1>计算工具</h1>
        <p>代码维护的独立工具页面。计算在浏览器本地完成，不上传输入内容。</p>
      </header>
      <div className="tool-grid">
        <TimestampTool />
        <section className="tool-panel">
          <p className="eyebrow">EXTENSIBLE BY CODE</p>
          <h2>保持边界清晰</h2>
          <p className="muted">复杂工具使用经过代码审查的组件实现，后台不提供任意 JavaScript 执行入口。</p>
        </section>
      </div>
    </div>
  )
}
