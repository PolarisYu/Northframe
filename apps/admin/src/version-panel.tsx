import { useEffect, useState } from 'react'
import type { AdminOverview } from './auth'
import {
  APP_VERSION,
  VERSION_OSS_PROJECTS,
  VERSION_PACKAGES,
  VERSION_PRODUCTS,
  VERSION_REFERENCE_PROJECTS,
  type VersionLogoId,
} from './version-data'

function LogoMark({ id, size = 'md' }: { id: VersionLogoId; size?: 'sm' | 'md' | 'lg' }) {
  const className = `version-logo version-logo--${size}`
  switch (id) {
    case 'northframe':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Northframe">
          <rect width="48" height="48" rx="2" fill="#0078d4" />
          <path d="M12 36V12h5.2l13.6 16.6V12H36v24h-5.2L17.2 19.4V36z" fill="#fff" />
          <rect x="33" y="30" width="4" height="4" fill="#8ff0d0" />
        </svg>
      )
    case 'editor':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Northframe Editor">
          <rect width="48" height="48" rx="2" fill="#161a20" />
          <path d="M18 16l-8 8 8 8M30 16l8 8-8 8M27 13l-6 22" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="21" y="19" width="2.4" height="10" fill="#f2a33a" />
        </svg>
      )
    case 'react':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="React">
          <rect width="48" height="48" rx="2" fill="#e8f8ff" />
          <g fill="none" stroke="#1496c8" strokeWidth="2">
            <ellipse cx="24" cy="24" rx="17" ry="6.6" />
            <ellipse cx="24" cy="24" rx="17" ry="6.6" transform="rotate(60 24 24)" />
            <ellipse cx="24" cy="24" rx="17" ry="6.6" transform="rotate(120 24 24)" />
          </g>
          <circle cx="24" cy="24" r="3.2" fill="#1496c8" />
        </svg>
      )
    case 'next':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Next.js">
          <rect width="48" height="48" rx="2" fill="#f3f3f1" />
          <circle cx="24" cy="24" r="17" fill="#111" />
          <path d="M16 33V15h4.2l11.6 14.8V15H36v18h-4.2L20.2 18.6V33z" fill="#fff" />
        </svg>
      )
    case 'fastify':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Fastify">
          <rect width="48" height="48" rx="2" fill="#15181c" />
          <path d="M14 11h21v5H19.8v6.5H32v5H19.8V37H14z" fill="#fff" />
          <path d="M21 11h4l14 26h-4z" fill="#4cb050" opacity="0.85" />
        </svg>
      )
    case 'vite':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Vite">
          <rect width="48" height="48" rx="2" fill="#f3efff" />
          <path d="M10 14h28L25.4 40h-2.8z" fill="#646cff" />
          <path d="M23 13l8 0-5 14h5l-9 13 2-10h-4z" fill="#ffd028" />
        </svg>
      )
    case 'typescript':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="TypeScript">
          <rect width="48" height="48" rx="2" fill="#3178c6" />
          <text x="24" y="31" textAnchor="middle" fill="#fff" fontFamily="system-ui, sans-serif" fontSize="18" fontWeight="700">TS</text>
        </svg>
      )
    case 'node':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Node.js">
          <rect width="48" height="48" rx="2" fill="#edf7ec" />
          <polygon points="24,8 38,16 38,32 24,40 10,32 10,16" fill="#539e43" />
          <text x="24" y="29" textAnchor="middle" fill="#fff" fontFamily="system-ui, sans-serif" fontSize="12" fontWeight="700">JS</text>
        </svg>
      )
    case 'sqlite':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="SQLite">
          <rect width="48" height="48" rx="2" fill="#eaf5fb" />
          <g fill="#0b6b98">
            <ellipse cx="24" cy="14" rx="11" ry="4.2" />
            <path d="M13 14v6c0 2.3 4.9 4.2 11 4.2s11-1.9 11-4.2v-6c0 2.3-4.9 4.2-11 4.2S13 16.3 13 14z" opacity="0.9" />
            <path d="M13 24v6c0 2.3 4.9 4.2 11 4.2s11-1.9 11-4.2v-6c0 2.3-4.9 4.2-11 4.2S13 26.3 13 24z" opacity="0.75" />
          </g>
          <path d="M29 34l5-3-5-3z" fill="#f6c343" />
        </svg>
      )
    case 'zod':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Zod">
          <rect width="48" height="48" rx="2" fill="#eef0ff" />
          <path d="M13 13h22l-8 9h8L17 35l5-9h-9z" fill="#4a5fd9" />
        </svg>
      )
    case 'yaml':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="YAML">
          <rect width="48" height="48" rx="2" fill="#23272f" />
          <text x="24" y="29" textAnchor="middle" fill="#fff" fontFamily="ui-monospace, Consolas, monospace" fontSize="11" fontWeight="700">YAML</text>
          <rect x="10" y="34" width="28" height="2" fill="#f2a33a" />
        </svg>
      )
    case 'katex':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="KaTeX">
          <rect width="48" height="48" rx="2" fill="#123c3d" />
          <path d="M9 27l8-3 4 9 6-19h12" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M25 29h13M31.5 23v12" stroke="#8fe3d6" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    case 'mermaid':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Mermaid">
          <rect width="48" height="48" rx="2" fill="#e8fbff" />
          <path d="M9 32c5-10 10-10 15-4s10 7 15-3" fill="none" stroke="#0e8aa0" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M13 38c5-6 9-6 14-2s9 4 12-1" fill="none" stroke="#76c7d4" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="30" cy="15" r="5" fill="#ff7a8a" />
          <path d="M30 20c-4 3-3 7-3 7" fill="none" stroke="#0e8aa0" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )
    case 'unified':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Unified">
          <rect width="48" height="48" rx="2" fill="#22262d" />
          <path d="M13 14l11 10 11-10M24 24v13M14 36l10-12 10 12" fill="none" stroke="#d7dce3" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="13" cy="14" r="3" fill="#6bc5ff" />
          <circle cx="35" cy="14" r="3" fill="#f6b84c" />
          <circle cx="24" cy="37" r="3" fill="#8be0a5" />
        </svg>
      )
    case 'highlight':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="highlight.js">
          <rect width="48" height="48" rx="2" fill="#171b22" />
          <path d="M18 15l-8 9 8 9M30 15l8 9-8 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="18" y="22" width="12" height="4" fill="#f2a33a" />
          <rect x="20" y="29" width="8" height="3" fill="#6bc5ff" />
        </svg>
      )
    case 'sharp':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="sharp">
          <rect width="48" height="48" rx="2" fill="#22262c" />
          <polygon points="24,12 39,20 31,24" fill="#f0a33b" />
          <polygon points="24,12 31,24 24,25" fill="#f6c56a" />
          <polygon points="39,20 39,36 31,24" fill="#d9822b" />
          <polygon points="24,36 39,36 31,24" fill="#f0a33b" />
          <polygon points="9,20 24,12 24,25" fill="#f6c56a" />
          <polygon points="9,20 24,25 9,36" fill="#d9822b" />
          <polygon points="9,36 24,25 24,36" fill="#f0a33b" opacity="0.8" />
        </svg>
      )
    case 'mcp':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Model Context Protocol">
          <rect width="48" height="48" rx="2" fill="#eef5ff" />
          <path d="M14 15h13M14 15v10M31 17v10M18 34h16" fill="none" stroke="#4d6bfe" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="14" cy="15" r="3.2" fill="#4d6bfe" />
          <circle cx="31" cy="15" r="3.2" fill="#23a78a" />
          <circle cx="30" cy="34" r="3.2" fill="#4d6bfe" />
          <path d="M12 43h24" stroke="#9fb1ff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'pixelarticons':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="Pixelarticons">
          <rect width="48" height="48" rx="2" fill="#f1f1ed" />
          <g fill="#1a1c20">
            <rect x="10" y="10" width="6" height="6" /><rect x="16" y="16" width="6" height="6" /><rect x="22" y="10" width="6" height="6" /><rect x="28" y="16" width="6" height="6" />
            <rect x="12" y="28" width="6" height="6" /><rect x="18" y="26" width="6" height="6" /><rect x="24" y="30" width="6" height="6" /><rect x="32" y="26" width="6" height="6" />
          </g>
          <g fill="#0078d4">
            <rect x="28" y="8" width="6" height="6" /><rect x="34" y="14" width="4" height="4" /><rect x="10" y="26" width="4" height="4" />
          </g>
        </svg>
      )
    case 'opencode':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="OpenCode">
          <rect width="48" height="48" rx="2" fill="#121417" />
          <path d="M15 13l10 11-10 11M25 14h9v10h-9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="29" y="27" width="9" height="7" fill="#6bc5ff" />
          <rect x="32" y="16" width="3" height="6" fill="#8ff0d0" />
        </svg>
      )
    case 'tooling':
      return (
        <svg className={className} viewBox="0 0 48 48" role="img" aria-label="esbuild / tsx / concurrently">
          <rect width="48" height="48" rx="2" fill="#f0f0ea" />
          <path d="M16 15l-9 9 9 9M32 15l9 9-9 9" fill="none" stroke="#333" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M27 12l-7 24" stroke="#0078d4" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      )
    default:
      return null
  }
}

export function VersionPanel({ overview = null }: { overview?: AdminOverview | null }) {
  const [serviceVersion, setServiceVersion] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/v1/health', { headers: { accept: 'application/json' }, credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        if (!active) return
        if (data && typeof data === 'object' && 'version' in data && typeof data.version === 'string') {
          setServiceVersion(data.version)
        }
      })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  const releaseId = overview?.release.current?.id ?? null
  const releaseLabel = !overview ? '读取中…' : releaseId ? releaseId.slice(0, 12) : '尚未发布'
  const versionTag = (version: string) => (/^\d/.test(version) ? `v${version}` : version)

  return (
    <section className="console-main version-page" aria-label="版本信息">
      <header className="version-hero">
        <div className="version-hero-brand">
          <LogoMark id="northframe" size="lg" />
          <div>
            <p className="eyebrow">VERSION / OPEN SOURCE / ATTRIBUTION</p>
            <h1>版本信息</h1>
            <p className="version-hero-lead">
              Northframe 及其独立编辑器 Northframe Editor，并致谢所有被直接使用与提供设计参考的开源项目。
              页面中的所有名称与标识仅用于说明、归属与识别。
            </p>
          </div>
        </div>
        <div className="version-hero-meta" aria-label="版本摘要">
          <div>
            <span>Northframe 版本</span>
            <strong>v{APP_VERSION}</strong>
          </div>
          <div>
            <span>服务端版本</span>
            <strong>{serviceVersion ? `v${serviceVersion}` : '读取中…'}</strong>
          </div>
          <div>
            <span>当前线上发布</span>
            <strong title={releaseId ?? undefined}>{releaseLabel}</strong>
          </div>
          <div>
            <span>开源许可</span>
            <strong>MIT License</strong>
          </div>
        </div>
      </header>

      <section className="version-section" aria-labelledby="version-products-title">
        <header className="version-section-head">
          <span>01</span>
          <div>
            <h2 id="version-products-title">Northframe 核心与编辑器</h2>
            <p>同一仓库中的主产品与可独立复用的编辑器包；共享模板壳让后台预览与公开站保持一致。</p>
          </div>
        </header>
        <div className="version-products">
          {VERSION_PRODUCTS.map((product) => (
            <article key={product.id} className={`version-product version-product--${product.id}`}>
              <div className="version-product-head">
                <LogoMark id={product.logo} size="lg" />
                <div>
                  <div className="version-product-title-row">
                    <h3>{product.name}</h3>
                    <span className="version-chip is-accent">v{product.version}</span>
                    <span className="version-chip">{product.license}</span>
                  </div>
                  <p className="version-package-name">{product.packageName}</p>
                  <p className="version-product-tagline">{product.tagline}</p>
                </div>
              </div>
              <p className="version-product-desc">{product.description}</p>
              <ul className="version-highlights">
                {product.highlights.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <div className="version-links">
                {product.links.map((link) => (
                  <a key={link.url} href={link.url} target="_blank" rel="noreferrer noopener">
                    {link.label} ↗
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>
        <div className="version-package-strip">
          {VERSION_PACKAGES.map((pkg) => (
            <div key={pkg.name} className="version-package-item">
              <div>
                <code>{pkg.name}</code>
                <span>v{pkg.version}</span>
              </div>
              <small>{pkg.role}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="version-section" aria-labelledby="version-oss-title">
        <header className="version-section-head">
          <span>02</span>
          <div>
            <h2 id="version-oss-title">使用的开源项目</h2>
            <p>
              共 {VERSION_OSS_PROJECTS.length} 组直接依赖/内嵌资源：覆盖运行时、构建、内容渲染、图片处理、协议与视觉素材。
              所有资源均本地打包，不依赖外部 CDN 或运行时远程脚本。
            </p>
          </div>
        </header>
        <div className="version-oss-grid">
          {VERSION_OSS_PROJECTS.map((project) => (
            <article key={project.id} className="version-oss-card">
              <div className="version-oss-head">
                <LogoMark id={project.logo} size="md" />
                <div>
                  <h3>{project.name}</h3>
                  <p>{project.role}</p>
                </div>
                <a className="version-oss-link" href={project.url} target="_blank" rel="noreferrer noopener" aria-label={`${project.name} 仓库`}>
                  ↗
                </a>
              </div>
              <div className="version-meta-row">
                <span className="version-chip">{versionTag(project.version)}</span>
                <span className="version-chip">{project.license}</span>
              </div>
              <p className="version-oss-desc">{project.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="version-section" aria-labelledby="version-reference-title">
        <header className="version-section-head">
          <span>03</span>
          <div>
            <h2 id="version-reference-title">设计参考与评审项目</h2>
            <p>以下项目仅作为交互、架构或方案评审参考，未复制其源码或作为当前运行时依赖；各项目许可与归属归原作者所有。</p>
          </div>
        </header>
        <div className="version-reference-grid">
          {VERSION_REFERENCE_PROJECTS.map((project) => (
            <article key={project.id} className="version-reference-card">
              <span className="version-ref-mark" style={{ backgroundColor: project.color }} aria-hidden="true">
                {project.monogram}
              </span>
              <div className="version-reference-body">
                <div className="version-reference-title">
                  <h3>{project.name}</h3>
                  <span className="version-chip">{project.license}</span>
                </div>
                <p className="version-reference-status">{project.status}</p>
                <p className="version-reference-desc">{project.description}</p>
                <a href={project.url} target="_blank" rel="noreferrer noopener">
                  项目主页 ↗
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="version-attribution">
        <div className="version-attribution-mark">
          <span>MIT</span>
          <small>OPEN SOURCE</small>
        </div>
        <div>
          <h2>许可与归属说明</h2>
          <p>
            Northframe、Northframe Editor 与仓库内原创代码采用 MIT License。所有第三方项目的名称、标识与许可归其各自作者所有；
            完整版权与许可证文本见仓库根目录 <code>THIRD_PARTY_NOTICES.md</code> 与各项目仓库。页面中的 logo 为本地内联 SVG 装饰标识，
            仅用于技术归属说明，不代表任何官方背书。
          </p>
          <div className="version-links">
            <a href="https://github.com/PolarisYu/Northframe/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noreferrer noopener">第三方声明 ↗</a>
            <a href="https://github.com/PolarisYu/Northframe" target="_blank" rel="noreferrer noopener">源码仓库 ↗</a>
            <a href="https://github.com/PolarisYu/Northframe/wiki" target="_blank" rel="noreferrer noopener">Wiki 文档 ↗</a>
          </div>
        </div>
      </footer>
    </section>
  )
}
