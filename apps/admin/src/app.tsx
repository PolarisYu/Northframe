export function App() {
  return (
    <main className="console-shell">
      <header className="console-header">
        <span className="console-mark">N</span>
        <div>
          <strong>NORTHFRAME</strong>
          <span>LOCAL AUTHORING CONSOLE</span>
        </div>
      </header>
      <section className="console-main">
        <p className="eyebrow">ALPHA / SECURITY BOUNDARY</p>
        <h1>管理后台正在建立。</h1>
        <p>认证、CSRF 和原子内容写入完成之前，这里不会开放任何实际修改功能。</p>
        <div className="console-status">LOCAL PREVIEW · NO WRITE ACCESS</div>
      </section>
    </main>
  )
}
