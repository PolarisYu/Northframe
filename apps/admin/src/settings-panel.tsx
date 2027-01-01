import { useCallback, useEffect, useMemo, useState } from 'react'
import YAML from 'yaml'
import {
  DYNAMIC_BACKGROUND_PALETTES,
  DYNAMIC_BACKGROUND_PRESETS,
  DYNAMIC_BACKGROUND_TOGGLE_VARIANTS,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  siteSettingsSchema,
  type SiteLink,
  type SiteSettings,
  type SocialLink,
  type SocialPlatform,
} from '@northframe/content/site'
import {
  getSiteSettings,
  putSiteSettings,
  SiteSettingsSaveConflict,
  type SiteSettingsDocument,
} from './auth'
import { diffSiteSettings, formatSettingValue } from './settings-diff'
import { MediaPicker } from './media-picker'
import { OptionalPagesSettingsPanel } from './settings-pages'
import { useToast } from './toast'

type AssetField = 'logo' | 'favicon' | 'seoImage' | 'aboutAvatar'
type LinkSection = 'navigation' | 'social' | 'footer'

function emptyLink(): SiteLink {
  return { label: '', href: '' }
}

function emptySocialLink(): SocialLink {
  return { label: '', href: '', platform: 'auto' }
}

export function SettingsPanel({
  csrfToken,
  onNavigate,
}: {
  csrfToken: string
  onNavigate: (target: 'publish') => void
}) {
  const toast = useToast()
  const [document, setDocument] = useState<SiteSettingsDocument | null>(null)
  const [settings, setSettings] = useState<SiteSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [picker, setPicker] = useState<AssetField | null>(null)

  const load = useCallback(async () => {
    setError('')
    setConflict(false)
    try {
      const next = await getSiteSettings()
      setDocument(next)
      setSettings(structuredClone(next.settings))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取站点设置')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const dirty = Boolean(document && settings)
    && JSON.stringify(document?.settings) !== JSON.stringify(settings)
  const changes = useMemo(
    () => (document && settings ? diffSiteSettings(document.settings, settings) : []),
    [document, settings],
  )
  const currentYaml = useMemo(
    () => (settings ? YAML.stringify(settings, { lineWidth: 0 }) : ''),
    [settings],
  )

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function update(mutator: (draft: SiteSettings) => void) {
    setSettings((current) => {
      if (!current) return current
      const next = structuredClone(current)
      mutator(next)
      return next
    })
  }

  function updateLink(section: LinkSection, index: number, field: keyof SiteLink | 'platform', value: string) {
    update((draft) => {
      if (section === 'social') {
        const link = draft.social[index]
        if (!link) return
        if (field === 'platform') link.platform = value as SocialPlatform
        else if (field === 'label' || field === 'href') link[field] = value
        return
      }
      const links = section === 'footer' ? draft.footer.links : draft.navigation
      const link = links[index]
      if (link && (field === 'label' || field === 'href')) link[field] = value
    })
  }

  function addLink(section: LinkSection) {
    update((draft) => {
      if (section === 'social') {
        if (draft.social.length < 12) draft.social.push(emptySocialLink())
        return
      }
      const links = section === 'footer' ? draft.footer.links : draft.navigation
      if (links.length < 12) links.push(emptyLink())
    })
  }

  function removeLink(section: LinkSection, index: number) {
    update((draft) => {
      if (section === 'social') {
        draft.social.splice(index, 1)
        return
      }
      const links = section === 'footer' ? draft.footer.links : draft.navigation
      links.splice(index, 1)
    })
  }

  function moveLink(section: LinkSection, index: number, offset: -1 | 1) {
    update((draft) => {
      const links = section === 'social'
        ? draft.social
        : section === 'footer' ? draft.footer.links : draft.navigation
      const target = index + offset
      if (target < 0 || target >= links.length) return
      const current = links[index]
      const next = links[target]
      if (current && next) {
        links[index] = next
        links[target] = current
      }
    })
  }

  async function save(): Promise<boolean> {
    if (!settings || busy) return false
    const validated = siteSettingsSchema.safeParse(settings)
    if (!validated.success) {
      const message = validated.error.issues.slice(0, 6).map((issue) => (
        `${issue.path.join('.') || 'settings'}: ${issue.message}`
      )).join('；')
      setError(message)
      toast.error({ title: '站点设置无效', message })
      return false
    }
    setBusy(true)
    setError('')
    setConflict(false)
    try {
      const saved = await putSiteSettings(validated.data, document?.digest ?? null, csrfToken)
      setDocument(saved)
      setSettings(structuredClone(saved.settings))
      toast.success({
        title: '站点设置已保存',
        message: '已写入 content/site.yaml；公开站需要重新构建后才会更新。',
        duration: 5500,
      })
      return true
    } catch (reason) {
      if (reason instanceof SiteSettingsSaveConflict) {
        const message = '保存被拒绝：服务器上的设置已经变化。'
        setConflict(true)
        setError(message)
        toast.error({ title: '保存被拒绝', message })
      } else {
        const message = reason instanceof Error ? reason.message : '保存站点设置失败'
        setError(message)
        toast.error({ title: '保存设置失败', message })
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function pickAsset(url: string) {
    update((draft) => {
      if (picker === 'logo') draft.identity.logo = url
      if (picker === 'favicon') draft.identity.favicon = url
      if (picker === 'seoImage') draft.seo.image = url
      if (picker === 'aboutAvatar') draft.about.avatar = url
    })
    setPicker(null)
  }

  if (!settings || !document) {
    return (
      <section className="console-main settings-page">
        <p className="eyebrow">SITE / SETTINGS</p>
        <h1>站点设置</h1>
        {!error ? <p className="panel-note">正在读取设置…</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {error ? <button type="button" onClick={() => void load()}>重试</button> : null}
      </section>
    )
  }

  return (
    <section className="console-main settings-page">
      <header className="settings-head">
        <div>
          <p className="eyebrow">SITE / BUILD-TIME SETTINGS</p>
          <h1>站点设置</h1>
          <p>设置保存在 content/site.yaml，作为公开静态构建的输入；不是运行时数据库配置。</p>
        </div>
        <div className="settings-actions">
          <span className={dirty ? 'article-state is-dirty' : 'article-state'} aria-live="polite">{dirty ? `未保存 · ${changes.length} 项` : '已同步'}</span>
          <button type="button" onClick={() => void save()} disabled={busy || !dirty}>保存</button>
          <button
            type="button"
            className="is-primary"
            onClick={() => { void save().then((ok) => { if (ok) onNavigate('publish') }) }}
            disabled={busy}
          >
            保存并发布
          </button>
        </div>
      </header>

      {!document.exists ? (
        <p className="settings-default-note">site.yaml 尚不存在，当前显示内置默认值；首次保存会创建该文件。</p>
      ) : null}
      {error && !conflict ? <p className="form-error" role="alert">{error}</p> : null}
      {conflict ? (
        <div className="article-conflict" role="alert">
          <span>本地修改与服务器版本冲突。</span>
          <button type="button" onClick={() => void load()}>放弃本地修改并重新加载</button>
        </div>
      ) : null}

      <section className="settings-group">
        <header><span>01</span><div><h2>站点身份</h2><p>名称与描述用于页头、标题和站点元数据。</p></div></header>
        <div className="settings-fields">
          <label><span>站点名称</span><input value={settings.identity.name} maxLength={80} onChange={(event) => update((draft) => { draft.identity.name = event.target.value })} /></label>
          <label className="is-wide"><span>站点描述 · {settings.identity.description.length} / 300</span><textarea rows={3} value={settings.identity.description} onChange={(event) => update((draft) => { draft.identity.description = event.target.value })} /></label>
          <AssetInput
            label="Logo（公开 /media/... 或 HTTPS URL）"
            value={settings.identity.logo}
            onChange={(value) => update((draft) => { draft.identity.logo = value })}
            onPick={() => setPicker('logo')}
          />
          <AssetInput
            label="Favicon（支持 /favicon.ico 等公开路径）"
            value={settings.identity.favicon}
            onChange={(value) => update((draft) => { draft.identity.favicon = value })}
            onPick={() => setPicker('favicon')}
          />
        </div>
      </section>

      <LinkEditor
        title="导航"
        eyebrow="02"
        description="公开站顶部导航，按这里列出的顺序输出。"
        section="navigation"
        links={settings.navigation}
        onChange={updateLink}
        onAdd={addLink}
        onRemove={removeLink}
        onMove={moveLink}
      />

      <section className="settings-group">
        <header><span>03</span><div><h2>页脚</h2><p>版权文字、页脚链接与备案信息。</p></div></header>
        <div className="settings-fields">
          <label className="is-wide"><span>页脚文字</span><input value={settings.footer.text} maxLength={300} onChange={(event) => update((draft) => { draft.footer.text = event.target.value })} /></label>
          <label><span>引擎署名</span><input value={settings.footer.credit} maxLength={120} onChange={(event) => update((draft) => { draft.footer.credit = event.target.value })} /></label>
          <label><span>版权信息</span><input value={settings.footer.copyright} maxLength={120} onChange={(event) => update((draft) => { draft.footer.copyright = event.target.value })} /></label>
          <label className="is-wide"><span>ICP 备案号（纯文本）</span><input value={settings.footer.icp} maxLength={120} placeholder="例如：京ICP备12345678号-1" onChange={(event) => update((draft) => { draft.footer.icp = event.target.value })} /></label>
        </div>
        <LinkList
          section="footer"
          links={settings.footer.links}
          onChange={updateLink}
          onAdd={addLink}
          onRemove={removeLink}
          onMove={moveLink}
        />
      </section>

      <section className="settings-group">
        <header><span>04</span><div><h2>SEO 默认值</h2><p>文章可以使用自己的标题与导语；这里提供其余页面的默认值。</p></div></header>
        <div className="settings-fields">
          <label className="is-wide"><span>标题模板（必须包含 %s）</span><input value={settings.seo.titleTemplate} maxLength={120} onChange={(event) => update((draft) => { draft.seo.titleTemplate = event.target.value })} /></label>
          <label className="is-wide"><span>默认描述</span><textarea rows={3} value={settings.seo.description} maxLength={300} onChange={(event) => update((draft) => { draft.seo.description = event.target.value })} /></label>
          <label className="is-wide"><span>作者名称（用于 Person 结构化数据）</span><input value={settings.seo.author} maxLength={80} onChange={(event) => update((draft) => { draft.seo.author = event.target.value })} /></label>
          <AssetInput
            label="默认分享图（Open Graph）"
            value={settings.seo.image}
            onChange={(value) => update((draft) => { draft.seo.image = value })}
            onPick={() => setPicker('seoImage')}
          />
        </div>
      </section>

      <LinkEditor
        title="社交链接"
        eyebrow="05"
        description="用于页脚和关于页面；支持 HTTPS、站内路径与 mailto。关于页会按平台类型显示对应 logo，留空时使用“自动识别”。"
        section="social"
        links={settings.social}
        onChange={updateLink}
        onAdd={addLink}
        onRemove={removeLink}
        onMove={moveLink}
      />

      <section className="settings-group">
        <header><span>06</span><div><h2>关于页面</h2><p>关于页顶部展示头像、作者名称、标语与社交平台图标；个人介绍支持 Markdown。</p></div></header>
        <div className="settings-fields">
          <AssetInput
            label="作者头像（公开 /media/... 或 HTTPS URL；留空显示名称首字母）"
            value={settings.about.avatar}
            onChange={(value) => update((draft) => { draft.about.avatar = value })}
            onPick={() => setPicker('aboutAvatar')}
          />
          <label><span>作者显示名称（留空使用 SEO 作者名称）</span><input value={settings.about.name} maxLength={80} placeholder={settings.seo.author} onChange={(event) => update((draft) => { draft.about.name = event.target.value })} /></label>
          <label className="is-wide"><span>标语 · {settings.about.tagline.length} / 160</span><input value={settings.about.tagline} maxLength={160} onChange={(event) => update((draft) => { draft.about.tagline = event.target.value })} /></label>
          <label className="is-wide"><span>个人介绍（Markdown）· {settings.about.bio.length} / 2000</span><textarea rows={8} value={settings.about.bio} maxLength={2000} onChange={(event) => update((draft) => { draft.about.bio = event.target.value })} /></label>
          <p className="settings-field-note is-wide">社交平台图标来自上方“社交链接”中的平台选择；头像可在媒体库上传图片后选择。关于页内容只写入静态构建产物，不依赖运行时接口。</p>
        </div>
      </section>

      <section className="settings-group">
        <header><span>07</span><div><h2>外观与统计</h2><p>强调色在构建时写入 CSS；统计只保存受限标识符，不执行任意代码。</p></div></header>
        <div className="settings-fields">
          <label><span>浅色强调色</span><div className="settings-colour"><input type="color" value={settings.appearance.accentColor} aria-label="选择浅色强调色" onChange={(event) => update((draft) => { draft.appearance.accentColor = event.target.value })} /><input value={settings.appearance.accentColor} maxLength={7} onChange={(event) => update((draft) => { draft.appearance.accentColor = event.target.value })} /></div></label>
          <label><span>暗色强调色</span><div className="settings-colour"><input type="color" value={settings.appearance.accentColorDark} aria-label="选择暗色强调色" onChange={(event) => update((draft) => { draft.appearance.accentColorDark = event.target.value })} /><input value={settings.appearance.accentColorDark} maxLength={7} onChange={(event) => update((draft) => { draft.appearance.accentColorDark = event.target.value })} /></div></label>
          <label className="is-wide"><span>Analytics snippet ID（预留；不加载第三方脚本）</span><input value={settings.analytics.snippetId} maxLength={128} placeholder="留空；支持 UUID 等受限标识符" onChange={(event) => update((draft) => { draft.analytics.snippetId = event.target.value })} /></label>
        </div>
      </section>

      <section className="settings-group">
        <header><span>08</span><div><h2>动态背景</h2><p>公开站宽屏桌面（≥1024px）的趣味动态背景；移动端暂不启用。开关按钮位置固定于右下角，仅样式、配色与文案可自定义。</p></div></header>
        <div className="settings-fields">
          <label className="settings-check is-wide">
            <input type="checkbox" checked={settings.dynamicBackground.enabled} onChange={(event) => update((draft) => { draft.dynamicBackground.enabled = event.target.checked })} />
            <span>启用动态背景功能（关闭后公开站不显示入口按钮，也不会加载背景资源）</span>
          </label>
          <label className="settings-check is-wide">
            <input type="checkbox" checked={settings.dynamicBackground.defaultOn} onChange={(event) => update((draft) => { draft.dynamicBackground.defaultOn = event.target.checked })} />
            <span>宽屏桌面首次访问默认开启（访客的手动开关会保存在本机）</span>
          </label>
          <label><span>内置用例</span><select value={settings.dynamicBackground.preset} onChange={(event) => update((draft) => { draft.dynamicBackground.preset = event.target.value as SiteSettings['dynamicBackground']['preset'] })}>{DYNAMIC_BACKGROUND_PRESETS.map((preset) => <option key={preset} value={preset}>{preset === 'pixel-macintosh' ? '像素 Macintosh 图标墙' : preset}</option>)}</select></label>
          <label><span>默认配色</span><select value={settings.dynamicBackground.palette} onChange={(event) => update((draft) => { draft.dynamicBackground.palette = event.target.value as SiteSettings['dynamicBackground']['palette'] })}>{DYNAMIC_BACKGROUND_PALETTES.map((palette) => <option key={palette} value={palette}>{palette.toUpperCase()}</option>)}</select></label>
          <label><span>按钮样式</span><select value={settings.dynamicBackground.toggle.variant} onChange={(event) => update((draft) => { draft.dynamicBackground.toggle.variant = event.target.value as SiteSettings['dynamicBackground']['toggle']['variant'] })}>{DYNAMIC_BACKGROUND_TOGGLE_VARIANTS.map((variant) => <option key={variant} value={variant}>{variant === 'macintosh' ? '像素小电脑（仅图标，推荐）' : variant === 'keycap' ? '复古键帽' : variant === 'terminal' ? '终端提示符' : '极简方块'}</option>)}</select></label>
          <label><span>按钮文案 · {settings.dynamicBackground.toggle.label.length} / 24</span><input value={settings.dynamicBackground.toggle.label} maxLength={24} onChange={(event) => update((draft) => { draft.dynamicBackground.toggle.label = event.target.value })} /></label>
          <p className="settings-field-note is-wide">内置用例通过 <code>@northframe/content/site</code> 的 <code>dynamicBackground</code> 接口配置；按钮位置固定。自动开启仅限主页，进入文章等内页时会以像素淡出特效关闭，手动点击开关仍可重新打开；浅/暗主题均带内容区加权遮罩。像素小电脑样式为 44×44 图标按钮，开机点亮屏幕显示 <code>^_^</code>、关机黑屏，文案作为悬停提示与无障碍名称；其余样式直接显示文案。</p>
        </div>
      </section>

      <OptionalPagesSettingsPanel settings={settings} update={update} />

      <details className="settings-preview" open={dirty}>
        <summary>变更预览 · {changes.length} 项</summary>
        {changes.length === 0 ? <p className="panel-note">当前没有未保存变更。</p> : (
          <div className="settings-diff" role="region" aria-label="设置变更">
            {changes.slice(0, 60).map((change) => (
              <div key={change.path}>
                <strong>{change.label}</strong>
                <del>{formatSettingValue(change.before)}</del>
                <ins>{formatSettingValue(change.after)}</ins>
              </div>
            ))}
          </div>
        )}
      </details>

      <details className="settings-source">
        <summary>YAML 预览（只读）</summary>
        <pre>{currentYaml}</pre>
      </details>

      {picker ? <MediaPicker onPick={pickAsset} onClose={() => setPicker(null)} /> : null}
    </section>
  )
}

function AssetInput({ label, value, onChange, onPick }: {
  label: string
  value: string
  onChange: (value: string) => void
  onPick: () => void
}) {
  return (
    <label className="is-wide">
      <span>{label}</span>
      <div className="settings-asset">
        <input value={value} onChange={(event) => onChange(event.target.value)} placeholder="留空则使用站点默认资源" />
        <button type="button" onClick={onPick}>从媒体库选择</button>
      </div>
    </label>
  )
}

function LinkEditor({ title, eyebrow, description, ...props }: {
  title: string
  eyebrow: string
  description: string
  section: LinkSection
  links: Array<SiteLink & { platform?: SocialPlatform }>
  onChange: (section: LinkSection, index: number, field: keyof SiteLink | 'platform', value: string) => void
  onAdd: (section: LinkSection) => void
  onRemove: (section: LinkSection, index: number) => void
  onMove: (section: LinkSection, index: number, offset: -1 | 1) => void
}) {
  return (
    <section className="settings-group">
      <header><span>{eyebrow}</span><div><h2>{title}</h2><p>{description}</p></div></header>
      <LinkList {...props} />
    </section>
  )
}

function LinkList({ section, links, onChange, onAdd, onRemove, onMove }: {
  section: LinkSection
  links: Array<SiteLink & { platform?: SocialPlatform }>
  onChange: (section: LinkSection, index: number, field: keyof SiteLink | 'platform', value: string) => void
  onAdd: (section: LinkSection) => void
  onRemove: (section: LinkSection, index: number) => void
  onMove: (section: LinkSection, index: number, offset: -1 | 1) => void
}) {
  return (
    <div className="settings-links">
      {links.length === 0 ? <p className="panel-note">暂无链接。</p> : null}
      {links.map((link, index) => (
        <div className={`settings-link${section === 'social' ? ' has-platform' : ''}`} key={index}>
          <span className="settings-link-index">{String(index + 1).padStart(2, '0')}</span>
          <input aria-label={`${section} ${index + 1} 名称`} value={link.label} maxLength={60} placeholder="名称" onChange={(event) => onChange(section, index, 'label', event.target.value)} />
          <input aria-label={`${section} ${index + 1} 地址`} value={link.href} maxLength={2048} placeholder="/posts/ 或 https://…" onChange={(event) => onChange(section, index, 'href', event.target.value)} />
          {section === 'social' ? (
            <select
              aria-label={`${section} ${index + 1} 平台`}
              value={link.platform ?? 'auto'}
              onChange={(event) => onChange(section, index, 'platform', event.target.value)}
            >
              {SOCIAL_PLATFORMS.map((platform) => (
                <option key={platform} value={platform}>{SOCIAL_PLATFORM_LABELS[platform]}</option>
              ))}
            </select>
          ) : null}
          <div className="settings-link-actions">
            <button type="button" aria-label="上移" disabled={index === 0} onClick={() => onMove(section, index, -1)}>↑</button>
            <button type="button" aria-label="下移" disabled={index === links.length - 1} onClick={() => onMove(section, index, 1)}>↓</button>
            <button type="button" onClick={() => onRemove(section, index)}>删除</button>
          </div>
        </div>
      ))}
      <button type="button" className="settings-add-link" onClick={() => onAdd(section)} disabled={links.length >= 12}>添加链接</button>
    </div>
  )
}
