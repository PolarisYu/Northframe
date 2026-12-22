import type { Metadata } from 'next'
import { AboutProfile } from '../../components/info-pages'
import { siteSettings } from '../../lib/site'
import { buildPageMetadata } from '../../lib/site-metadata'

const about = siteSettings.about

export const metadata: Metadata = buildPageMetadata(siteSettings, {
  title: '关于',
  description: about.tagline.trim() || 'Polari_S_tation 是一个用于长期保存项目、技术与生活记录的个人站点。',
  path: '/about/',
})

export default function AboutPage() {
  return (
    <div className="shell page-section about-page">
      <AboutProfile about={about} fallbackName={siteSettings.seo.author} social={siteSettings.social} />
    </div>
  )
}
