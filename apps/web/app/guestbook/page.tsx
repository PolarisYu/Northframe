import type { Metadata } from 'next'
import { Comments } from '../../components/comments'
import { siteSettings } from '../../lib/site'
import { buildPageMetadata } from '../../lib/site-metadata'

export const metadata: Metadata = buildPageMetadata(siteSettings, {
  title: '留言板',
  description: '给 Polari_S_tation 留下一句话；所有留言经审核后公开展示。',
  path: '/guestbook/',
})

export default function GuestbookPage() {
  return (
    <div className="shell page-section guestbook-page">
      <header className="page-header">
        <p className="eyebrow">GUESTBOOK / LEAVE A NOTE</p>
        <h1>留言板</h1>
        <p className="guestbook-intro">不需要注册账号。写下想说的话，审核后会出现在这里。</p>
      </header>
      <Comments
        page="guestbook"
        title="留言"
        description="留言以纯文本展示，不支持 HTML；填写“网站”时只接受 https:// 链接。"
      />
    </div>
  )
}
