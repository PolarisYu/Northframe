import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import '@northframe/ui/tokens.css'
import '@northframe/ui/components.css'
import './globals.css'
import { ThemeToggle } from './theme-toggle'
import { site } from '../lib/content'
import { designPreviewsEnabled } from '../lib/design'

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: site.name,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  robots: { index: true, follow: true },
}

const themeBootstrap = `try{const t=localStorage.getItem('nf-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}`

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <a className="skip-link" href="#main-content">跳到正文</a>
        <header className="site-header">
          <div className="header-inner">
            <Link className="brand" href="/" aria-label={`${site.name} 首页`}>
              <span className="brand-mark" aria-hidden="true">N</span>
              <span>{site.name}</span>
            </Link>
            <nav className="main-nav" aria-label="主导航">
              <Link href="/">首页</Link>
              <Link href="/archive">归档</Link>
              <Link href="/c/tools">工具</Link>
              <Link href="/about">关于</Link>
              {designPreviewsEnabled ? <Link href="/design">版式</Link> : null}
            </nav>
            <div className="header-actions">
              <Link className="text-action" href="/search">搜索</Link>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main id="main-content">{children}</main>
        <footer className="site-footer">
          <div className="footer-inner">
            <div>
              <strong>{site.name}</strong>
              <p>把复杂留给构建，把简单留给阅读。</p>
            </div>
            <div className="footer-meta">
              <span>Powered by {site.engine}</span>
              <span>© 2025–2026 Polaris</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}
