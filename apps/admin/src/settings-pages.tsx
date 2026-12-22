import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { SiteSettings } from '@northframe/content/site'

type Update = (mutator: (draft: SiteSettings) => void) => void

function parseTags(value: string) {
  return value.split(/[,，]/).map((item) => item.trim()).filter(Boolean).slice(0, 8)
}

function TagsField({
  value,
  onChange,
  ariaLabel,
}: {
  value: string[]
  onChange: (next: string[]) => void
  ariaLabel: string
}) {
  const [text, setText] = useState(value.join(', '))
  const joined = value.join('\u0000')
  useEffect(() => {
    setText(value.join(', '))
    // Only resync when the stored tags change from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined])
  return (
    <input
      aria-label={ariaLabel}
      placeholder="标签，用逗号分隔"
      value={text}
      onChange={(event) => {
        setText(event.target.value)
        onChange(parseTags(event.target.value))
      }}
    />
  )
}

function PageDetails({
  index,
  title,
  enabled,
  children,
}: {
  index: number
  title: string
  enabled: boolean
  children: ReactNode
}) {
  return (
    <details className="settings-page-block">
      <summary>
        <span>{String(index).padStart(2, '0')}</span>
        <strong>{title}</strong>
        <em>{enabled ? '已启用' : '未启用'}</em>
      </summary>
      <div className="settings-page-body">{children}</div>
    </details>
  )
}

function PageIntroFields({
  page,
  onChange,
  note,
}: {
  page: { enabled: boolean; title: string; intro: string }
  onChange: (mutator: (draft: { enabled: boolean; title: string; intro: string }) => void) => void
  note?: string
}) {
  return (
    <>
      <div className="settings-fields">
        <label className="settings-check is-wide">
          <input
            type="checkbox"
            checked={page.enabled}
            onChange={(event) => onChange((draft) => { draft.enabled = event.target.checked })}
          />
          <span>启用此页面（导航与 Sitemap 会自动加入，若导航已有同路径链接则不重复添加）</span>
        </label>
        <label>
          <span>页面标题 / 导航名称</span>
          <input
            value={page.title}
            maxLength={80}
            onChange={(event) => onChange((draft) => { draft.title = event.target.value })}
          />
        </label>
        <label className="is-wide">
          <span>页面简介</span>
          <textarea
            rows={2}
            value={page.intro}
            maxLength={300}
            placeholder="显示在页面标题下方"
            onChange={(event) => onChange((draft) => { draft.intro = event.target.value })}
          />
        </label>
        {note ? <p className="settings-field-note is-wide">{note}</p> : null}
      </div>
    </>
  )
}

export function OptionalPagesSettingsPanel({ settings, update }: { settings: SiteSettings; update: Update }) {
  const pages = settings.pages
  return (
    <section className="settings-group">
      <header>
        <span>09</span>
        <div>
          <h2>可选页面</h2>
          <p>默认全部关闭。按需填写并启用后，公开站会生成静态页面，自动出现在导航和 Sitemap；配置随站点设置一起保存与发布。</p>
        </div>
      </header>
      <div className="settings-pages">
        <PageDetails index={1} title="友链" enabled={pages.links.enabled}>
          <PageIntroFields
            page={pages.links}
            onChange={(mutate) => update((draft) => mutate(draft.pages.links))}
            note="头像可填写 /media/... 或 HTTPS 图片地址；外部好友链接只接受 HTTPS 或站内绝对路径。"
          />
          <div className="settings-subhead">
            <strong>友链分组</strong>
            <button
              type="button"
              disabled={pages.links.groups.length >= 8}
              onClick={() => update((draft) => {
                if (draft.pages.links.groups.length < 8) draft.pages.links.groups.push({ name: '新分组', items: [] })
              })}
            >
              添加分组
            </button>
          </div>
          {pages.links.groups.map((group, groupIndex) => (
            <div className="settings-subblock" key={groupIndex}>
              <div className="settings-subrow">
                <input
                  aria-label={`友链分组 ${groupIndex + 1} 名称`}
                  value={group.name}
                  maxLength={60}
                  onChange={(event) => update((draft) => {
                    const current = draft.pages.links.groups[groupIndex]
                    if (current) current.name = event.target.value
                  })}
                />
                <button
                  type="button"
                  onClick={() => update((draft) => { draft.pages.links.groups.splice(groupIndex, 1) })}
                >
                  删除分组
                </button>
              </div>
              {group.items.map((item, itemIndex) => (
                <div className="settings-page-row is-links" key={itemIndex}>
                  <input
                    aria-label={`友链 ${groupIndex + 1}-${itemIndex + 1} 名称`}
                    placeholder="名称"
                    value={item.name}
                    maxLength={80}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.links.groups[groupIndex]?.items[itemIndex]
                      if (current) current.name = event.target.value
                    })}
                  />
                  <input
                    aria-label={`友链 ${groupIndex + 1}-${itemIndex + 1} 地址`}
                    placeholder="https://…"
                    value={item.url}
                    maxLength={2048}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.links.groups[groupIndex]?.items[itemIndex]
                      if (current) current.url = event.target.value
                    })}
                  />
                  <input
                    aria-label={`友链 ${groupIndex + 1}-${itemIndex + 1} 头像`}
                    placeholder="头像 /media/… 或 https://…（可空）"
                    value={item.avatar}
                    maxLength={2048}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.links.groups[groupIndex]?.items[itemIndex]
                      if (current) current.avatar = event.target.value
                    })}
                  />
                  <input
                    aria-label={`友链 ${groupIndex + 1}-${itemIndex + 1} 简介`}
                    placeholder="简介"
                    value={item.description}
                    maxLength={240}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.links.groups[groupIndex]?.items[itemIndex]
                      if (current) current.description = event.target.value
                    })}
                  />
                  <input
                    aria-label={`友链 ${groupIndex + 1}-${itemIndex + 1} RSS`}
                    placeholder="RSS 地址（可空）"
                    value={item.rss}
                    maxLength={2048}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.links.groups[groupIndex]?.items[itemIndex]
                      if (current) current.rss = event.target.value
                    })}
                  />
                  <TagsField
                    ariaLabel={`友链 ${groupIndex + 1}-${itemIndex + 1} 标签`}
                    value={item.tags}
                    onChange={(next) => update((draft) => {
                      const current = draft.pages.links.groups[groupIndex]?.items[itemIndex]
                      if (current) current.tags = next
                    })}
                  />
                  <button
                    type="button"
                    onClick={() => update((draft) => {
                      draft.pages.links.groups[groupIndex]?.items.splice(itemIndex, 1)
                    })}
                  >
                    删除
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="settings-add-link"
                disabled={group.items.length >= 60}
                onClick={() => update((draft) => {
                  const current = draft.pages.links.groups[groupIndex]
                  if (current && current.items.length < 60) {
                    current.items.push({ name: '', url: '', avatar: '', description: '', tags: [], rss: '' })
                  }
                })}
              >
                添加友链
              </button>
            </div>
          ))}
        </PageDetails>

        <PageDetails index={2} title="项目 / 作品集" enabled={pages.projects.enabled}>
          <PageIntroFields page={pages.projects} onChange={(mutate) => update((draft) => mutate(draft.pages.projects))} />
          {pages.projects.items.map((item, index) => (
            <div className="settings-page-row is-projects" key={index}>
              <input
                aria-label={`项目 ${index + 1} 名称`}
                placeholder="项目名称"
                value={item.name}
                maxLength={80}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.name = event.target.value
                })}
              />
              <select
                aria-label={`项目 ${index + 1} 状态`}
                value={item.status}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.status = event.target.value as typeof current.status
                })}
              >
                <option value="active">进行中</option>
                <option value="maintained">维护中</option>
                <option value="archived">已归档</option>
                <option value="planned">计划中</option>
              </select>
              <input
                aria-label={`项目 ${index + 1} 时间`}
                placeholder="2026 / 长期"
                value={item.period}
                maxLength={40}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.period = event.target.value
                })}
              />
              <input
                aria-label={`项目 ${index + 1} 项目地址`}
                placeholder="项目地址 https://…（可空）"
                value={item.url}
                maxLength={2048}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.url = event.target.value
                })}
              />
              <input
                aria-label={`项目 ${index + 1} 源码地址`}
                placeholder="源码地址 https://…（可空）"
                value={item.repo}
                maxLength={2048}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.repo = event.target.value
                })}
              />
              <TagsField
                ariaLabel={`项目 ${index + 1} 标签`}
                value={item.tags}
                onChange={(next) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.tags = next
                })}
              />
              <textarea
                aria-label={`项目 ${index + 1} 描述`}
                rows={2}
                placeholder="项目简介"
                value={item.description}
                maxLength={500}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.projects.items[index]
                  if (current) current.description = event.target.value
                })}
              />
              <button
                type="button"
                onClick={() => update((draft) => { draft.pages.projects.items.splice(index, 1) })}
              >
                删除
              </button>
            </div>
          ))}
          <button
            type="button"
            className="settings-add-link"
            disabled={pages.projects.items.length >= 60}
            onClick={() => update((draft) => {
              if (draft.pages.projects.items.length < 60) {
                draft.pages.projects.items.push({
                  name: '', description: '', url: '', repo: '', tags: [], status: 'active', period: '',
                })
              }
            })}
          >
            添加项目
          </button>
        </PageDetails>

        <PageDetails index={3} title="近况 / Now" enabled={pages.now.enabled}>
          <PageIntroFields page={pages.now} onChange={(mutate) => update((draft) => mutate(draft.pages.now))} />
          <div className="settings-fields">
            <label>
              <span>更新日期（纯文本，例如 2026-12）</span>
              <input
                value={pages.now.updatedAt}
                maxLength={40}
                onChange={(event) => update((draft) => { draft.pages.now.updatedAt = event.target.value })}
              />
            </label>
          </div>
          {pages.now.sections.map((section, index) => (
            <div className="settings-page-row is-sections" key={index}>
              <input
                aria-label={`近况小节 ${index + 1} 标题`}
                placeholder="小节标题，如 正在做"
                value={section.heading}
                maxLength={80}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.now.sections[index]
                  if (current) current.heading = event.target.value
                })}
              />
              <textarea
                aria-label={`近况小节 ${index + 1} 内容`}
                rows={3}
                placeholder="内容，空行分段"
                value={section.body}
                maxLength={1200}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.now.sections[index]
                  if (current) current.body = event.target.value
                })}
              />
              <button
                type="button"
                onClick={() => update((draft) => { draft.pages.now.sections.splice(index, 1) })}
              >
                删除
              </button>
            </div>
          ))}
          <button
            type="button"
            className="settings-add-link"
            disabled={pages.now.sections.length >= 12}
            onClick={() => update((draft) => {
              if (draft.pages.now.sections.length < 12) {
                draft.pages.now.sections.push({ heading: '', body: '' })
              }
            })}
          >
            添加小节
          </button>
        </PageDetails>

        <PageDetails index={4} title="书影音 / 阅读清单" enabled={pages.library.enabled}>
          <PageIntroFields page={pages.library} onChange={(mutate) => update((draft) => mutate(draft.pages.library))} />
          {pages.library.items.map((item, index) => (
            <div className="settings-page-row is-library" key={index}>
              <input
                aria-label={`书影音 ${index + 1} 标题`}
                placeholder="标题"
                value={item.title}
                maxLength={80}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.title = event.target.value
                })}
              />
              <input
                aria-label={`书影音 ${index + 1} 作者/导演/艺人`}
                placeholder="作者 / 导演 / 艺人"
                value={item.creator}
                maxLength={80}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.creator = event.target.value
                })}
              />
              <select
                aria-label={`书影音 ${index + 1} 类型`}
                value={item.type}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.type = event.target.value as typeof current.type
                })}
              >
                <option value="book">书</option>
                <option value="movie">影</option>
                <option value="music">音</option>
                <option value="other">其他</option>
              </select>
              <select
                aria-label={`书影音 ${index + 1} 状态`}
                value={item.status}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.status = event.target.value as typeof current.status
                })}
              >
                <option value="planned">想读 / 想看</option>
                <option value="doing">在读 / 在看</option>
                <option value="done">已读 / 已看</option>
              </select>
              <input
                aria-label={`书影音 ${index + 1} 评分`}
                placeholder="评分，如 9/10 或 ★★★★☆"
                value={item.rating}
                maxLength={20}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.rating = event.target.value
                })}
              />
              <input
                aria-label={`书影音 ${index + 1} 封面`}
                placeholder="封面 /media/… 或 https://…（可空）"
                value={item.cover}
                maxLength={2048}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.cover = event.target.value
                })}
              />
              <input
                aria-label={`书影音 ${index + 1} 链接`}
                placeholder="详情链接 https://…（可空）"
                value={item.url}
                maxLength={2048}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.url = event.target.value
                })}
              />
              <textarea
                aria-label={`书影音 ${index + 1} 短评`}
                rows={2}
                placeholder="短评（可空）"
                value={item.note}
                maxLength={500}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.library.items[index]
                  if (current) current.note = event.target.value
                })}
              />
              <button
                type="button"
                onClick={() => update((draft) => { draft.pages.library.items.splice(index, 1) })}
              >
                删除
              </button>
            </div>
          ))}
          <button
            type="button"
            className="settings-add-link"
            disabled={pages.library.items.length >= 100}
            onClick={() => update((draft) => {
              if (draft.pages.library.items.length < 100) {
                draft.pages.library.items.push({
                  title: '', creator: '', type: 'book', status: 'done', rating: '', note: '', cover: '', url: '',
                })
              }
            })}
          >
            添加条目
          </button>
        </PageDetails>

        <PageDetails index={5} title="资源导航" enabled={pages.resources.enabled}>
          <PageIntroFields page={pages.resources} onChange={(mutate) => update((draft) => mutate(draft.pages.resources))} />
          <div className="settings-subhead">
            <strong>资源分组</strong>
            <button
              type="button"
              disabled={pages.resources.groups.length >= 8}
              onClick={() => update((draft) => {
                if (draft.pages.resources.groups.length < 8) draft.pages.resources.groups.push({ name: '新分组', items: [] })
              })}
            >
              添加分组
            </button>
          </div>
          {pages.resources.groups.map((group, groupIndex) => (
            <div className="settings-subblock" key={groupIndex}>
              <div className="settings-subrow">
                <input
                  aria-label={`资源分组 ${groupIndex + 1} 名称`}
                  value={group.name}
                  maxLength={60}
                  onChange={(event) => update((draft) => {
                    const current = draft.pages.resources.groups[groupIndex]
                    if (current) current.name = event.target.value
                  })}
                />
                <button
                  type="button"
                  onClick={() => update((draft) => { draft.pages.resources.groups.splice(groupIndex, 1) })}
                >
                  删除分组
                </button>
              </div>
              {group.items.map((item, itemIndex) => (
                <div className="settings-page-row is-links" key={itemIndex}>
                  <input
                    aria-label={`资源 ${groupIndex + 1}-${itemIndex + 1} 名称`}
                    placeholder="名称"
                    value={item.name}
                    maxLength={80}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.resources.groups[groupIndex]?.items[itemIndex]
                      if (current) current.name = event.target.value
                    })}
                  />
                  <input
                    aria-label={`资源 ${groupIndex + 1}-${itemIndex + 1} 地址`}
                    placeholder="https://…"
                    value={item.url}
                    maxLength={2048}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.resources.groups[groupIndex]?.items[itemIndex]
                      if (current) current.url = event.target.value
                    })}
                  />
                  <input
                    aria-label={`资源 ${groupIndex + 1}-${itemIndex + 1} 简介`}
                    placeholder="简介"
                    value={item.description}
                    maxLength={240}
                    onChange={(event) => update((draft) => {
                      const current = draft.pages.resources.groups[groupIndex]?.items[itemIndex]
                      if (current) current.description = event.target.value
                    })}
                  />
                  <TagsField
                    ariaLabel={`资源 ${groupIndex + 1}-${itemIndex + 1} 标签`}
                    value={item.tags}
                    onChange={(next) => update((draft) => {
                      const current = draft.pages.resources.groups[groupIndex]?.items[itemIndex]
                      if (current) current.tags = next
                    })}
                  />
                  <button
                    type="button"
                    onClick={() => update((draft) => {
                      draft.pages.resources.groups[groupIndex]?.items.splice(itemIndex, 1)
                    })}
                  >
                    删除
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="settings-add-link"
                disabled={group.items.length >= 60}
                onClick={() => update((draft) => {
                  const current = draft.pages.resources.groups[groupIndex]
                  if (current && current.items.length < 60) {
                    current.items.push({ name: '', url: '', description: '', tags: [] })
                  }
                })}
              >
                添加资源
              </button>
            </div>
          ))}
        </PageDetails>

        <PageDetails index={6} title="更新日志 / Changelog" enabled={pages.changelog.enabled}>
          <PageIntroFields page={pages.changelog} onChange={(mutate) => update((draft) => mutate(draft.pages.changelog))} />
          {pages.changelog.entries.map((entry, index) => (
            <div className="settings-page-row is-changelog" key={index}>
              <input
                aria-label={`更新日志 ${index + 1} 日期`}
                placeholder="日期，如 2026-12"
                value={entry.date}
                maxLength={20}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.changelog.entries[index]
                  if (current) current.date = event.target.value
                })}
              />
              <input
                aria-label={`更新日志 ${index + 1} 版本`}
                placeholder="版本，如 v0.1.0"
                value={entry.version}
                maxLength={40}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.changelog.entries[index]
                  if (current) current.version = event.target.value
                })}
              />
              <input
                aria-label={`更新日志 ${index + 1} 标题`}
                placeholder="更新标题"
                value={entry.title}
                maxLength={80}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.changelog.entries[index]
                  if (current) current.title = event.target.value
                })}
              />
              <TagsField
                ariaLabel={`更新日志 ${index + 1} 标签`}
                value={entry.tags}
                onChange={(next) => update((draft) => {
                  const current = draft.pages.changelog.entries[index]
                  if (current) current.tags = next
                })}
              />
              <textarea
                aria-label={`更新日志 ${index + 1} 内容`}
                rows={3}
                placeholder="更新内容，空行分段"
                value={entry.body}
                maxLength={1200}
                onChange={(event) => update((draft) => {
                  const current = draft.pages.changelog.entries[index]
                  if (current) current.body = event.target.value
                })}
              />
              <button
                type="button"
                onClick={() => update((draft) => { draft.pages.changelog.entries.splice(index, 1) })}
              >
                删除
              </button>
            </div>
          ))}
          <button
            type="button"
            className="settings-add-link"
            disabled={pages.changelog.entries.length >= 100}
            onClick={() => update((draft) => {
              if (draft.pages.changelog.entries.length < 100) {
                draft.pages.changelog.entries.push({ date: '', version: '', title: '', body: '', tags: [] })
              }
            })}
          >
            添加更新记录
          </button>
        </PageDetails>
      </div>
    </section>
  )
}
