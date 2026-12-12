import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import '@northframe/ui/tokens.css'
import '@northframe/ui/components.css'
import 'katex/dist/katex.min.css'
import './globals.css'
import { ThemeToggle } from './theme-toggle'
import { ImageZoom } from '../components/image-lightbox'
import { ScrollChrome } from '../components/scroll-chrome'
import { ImageLoading } from '../components/image-loading'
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

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.25" stroke="currentColor" strokeWidth="1.35" />
      <path d="m10.25 10.25 3.5 3.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="square" />
    </svg>
  )
}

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
              <Link className="text-action search-link" href="/search" aria-label="搜索公开文章"><SearchIcon /><span>搜索</span></Link>
              <ThemeToggle />
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>{children}</main>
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
        <ScrollChrome />
        <ImageLoading />
        <ImageZoom />
      </body>
    </html>
  )
}
