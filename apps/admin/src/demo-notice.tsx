import type { AdminDemoConfig } from './runtime-config'

function limitationsList(demo: AdminDemoConfig) {
  return Array.isArray(demo.limitations)
    ? demo.limitations.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
}

export function DemoAccessNotice({ demo }: { demo: AdminDemoConfig }) {
  const username = demo.username?.trim()
  const password = demo.password?.trim()
  const limitations = limitationsList(demo)
  return (
    <aside className="demo-access-notice" aria-label="演示体验账号">
      <p className="eyebrow">DEMO ACCESS / SHARED ACCOUNT</p>
      <h2>{demo.title?.trim() || 'Northframe 演示后台'}</h2>
      {demo.notice ? <p>{demo.notice}</p> : null}
      <dl className="demo-credentials">
        <div>
          <dt>用户名</dt>
          <dd><code>{username || '见演示站说明'}</code></dd>
        </div>
        <div>
          <dt>密码</dt>
          <dd><code>{password || '见演示站说明'}</code></dd>
        </div>
      </dl>
      {limitations.length > 0 ? (
        <ul className="demo-limitations">
          {limitations.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : null}
      {demo.adminUrl ? (
        <p className="demo-admin-url">
          后台地址：<code>{demo.adminUrl}</code>
        </p>
      ) : null}
    </aside>
  )
}

export function DemoModeBanner({ demo }: { demo: AdminDemoConfig }) {
  const limitations = limitationsList(demo)
  return (
    <div className="demo-mode-banner" role="note" aria-label="演示模式说明">
      <strong>演示模式</strong>
      <span>{demo.title?.trim() || 'Northframe 演示后台'}</span>
      {demo.notice ? <span>{demo.notice}</span> : null}
      {limitations.length > 0 ? (
        <span className="demo-mode-limits">{limitations.join(' · ')}</span>
      ) : null}
    </div>
  )
}
