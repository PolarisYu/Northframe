import type { Metadata } from 'next'
import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import '@northframe/ui/tokens.css'
import '@northframe/ui/components.css'
import 'katex/dist/katex.min.css'
import './globals.css'
import './dynamic-background.css'
import './info-pages.css'
import { ThemeToggle } from './theme-toggle'
import { DynamicBackground } from '../components/dynamic-background'
import { ImageZoom } from '../components/image-lightbox'
import { ScrollChrome } from '../components/scroll-chrome'
import { ImageLoading } from '../components/image-loading'
import { site, siteSettings } from '../lib/site'
import { navigationWithOptionalPages } from '../lib/optional-pages'
import { accentCssVariables } from '../lib/accent'
import { buildSiteMetadata } from '../lib/site-metadata'
import { buildSiteJsonLd } from '../lib/structured-data'
import { JsonLd } from '../components/json-ld'
import { designPreviewsEnabled } from '../lib/design'

export const metadata: Metadata = buildSiteMetadata(siteSettings, site.url)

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
  const accentStyle = accentCssVariables(siteSettings.appearance) as CSSProperties
  const baseNavigation = navigationWithOptionalPages(siteSettings)
  const navigation = designPreviewsEnabled
    ? [...baseNavigation, { label: '版式', href: '/design' }]
    : baseNavigation
  return (
    <html lang="zh-CN" data-scroll-behavior="smooth" suppressHydrationWarning style={accentStyle}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
        <JsonLd data={buildSiteJsonLd(siteSettings, site.url)} />
      </head>
      <body>
        <a className="skip-link" href="#main-content">跳到正文</a>
        <header className="site-header">
          <div className="header-inner">
            <Link className="brand" href="/" aria-label={`${site.name} 首页`}>
              {siteSettings.identity.logo ? (
                // Dynamic public/HTTPS settings cannot use a statically configured next/image loader.
                // eslint-disable-next-line @next/next/no-img-element
                <img className="brand-logo" src={siteSettings.identity.logo} alt="" />
              ) : <span className="brand-mark" aria-hidden="true">N</span>}
              <span>{site.name}</span>
            </Link>
            <nav className="main-nav" aria-label="主导航">
              {navigation.map((item, index) => (
                item.href.startsWith('/')
                  ? <Link key={`${index}-${item.href}`} href={item.href}>{item.label}</Link>
                  : <a key={`${index}-${item.href}`} href={item.href} rel="noopener noreferrer">{item.label}</a>
              ))}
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
              {siteSettings.footer.text ? <p>{siteSettings.footer.text}</p> : null}
              {siteSettings.footer.links.length > 0 || siteSettings.social.length > 0 ? (
                <nav className="footer-links" aria-label="页脚与社交链接">
                  {[...siteSettings.footer.links, ...siteSettings.social].map((item, index) => (
                    item.href.startsWith('/')
                      ? <Link key={`${index}-${item.href}`} href={item.href}>{item.label}</Link>
                      : <a key={`${index}-${item.href}`} href={item.href} rel="noopener noreferrer">{item.label}</a>
                  ))}
                </nav>
              ) : null}
            </div>
            <div className="footer-meta">
              {siteSettings.footer.credit ? <span>{siteSettings.footer.credit}</span> : null}
              {siteSettings.footer.copyright ? <span>{siteSettings.footer.copyright}</span> : null}
              {siteSettings.footer.icp ? <span>{siteSettings.footer.icp}</span> : null}
            </div>
          </div>
        </footer>
        <DynamicBackground settings={siteSettings.dynamicBackground} />
        <ScrollChrome />
        <ImageLoading />
        <ImageZoom />
      </body>
    </html>
  )
}
