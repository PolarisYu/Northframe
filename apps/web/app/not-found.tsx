import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="shell page-section narrow-section">
      <p className="eyebrow">404 / NOT FOUND</p>
      <h1>这个格子是空的。</h1>
      <p className="muted">页面可能已移动，或者从未公开发布。</p>
      <Link className="button-primary" href="/archive">返回文章归档 <span aria-hidden="true">&gt;</span></Link>
    </div>
  )
}
