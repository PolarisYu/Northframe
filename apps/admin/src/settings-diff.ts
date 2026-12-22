import type { SiteSettings } from '@northframe/content/site'

export interface SettingsChange {
  path: string
  label: string
  before: unknown
  after: unknown
}

const LABELS: Record<string, string> = {
  'identity.name': '站点名称',
  'identity.description': '站点描述',
  'identity.logo': 'Logo',
  'identity.favicon': 'Favicon',
  'footer.text': '页脚文字',
  'footer.credit': '引擎署名',
  'footer.copyright': '版权信息',
  'footer.icp': 'ICP 备案',
  'seo.titleTemplate': '标题模板',
  'seo.description': 'SEO 默认描述',
  'seo.author': '作者名称',
  'seo.image': 'SEO 默认图片',
  'appearance.accentColor': '浅色强调色',
  'appearance.accentColorDark': '暗色强调色',
  'analytics.snippetId': '统计 ID',
  'about.avatar': '作者头像',
  'about.name': '作者显示名称',
  'about.tagline': '关于页标语',
  'about.bio': '个人介绍',
  'dynamicBackground.enabled': '动态背景功能',
  'dynamicBackground.preset': '动态背景内置用例',
  'dynamicBackground.palette': '动态背景配色',
  'dynamicBackground.defaultOn': '动态背景默认开启',
  'dynamicBackground.toggle.variant': '动态背景按钮样式',
  'dynamicBackground.toggle.label': '动态背景按钮文案',
}

function flatten(value: unknown, prefix = '', output = new Map<string, unknown>()) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => flatten(item, `${prefix}.${index}`, output))
    return output
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, output)
    }
    return output
  }
  output.set(prefix, value)
  return output
}

const PAGE_NAMES: Record<string, string> = {
  links: '友链',
  projects: '项目',
  now: '近况',
  library: '书影音',
  resources: '资源导航',
  changelog: '更新日志',
}

const FIELD_NAMES: Record<string, string> = {
  enabled: '启用',
  title: '标题',
  intro: '简介',
  updatedAt: '更新日期',
  name: '名称',
  url: '地址',
  avatar: '头像',
  description: '简介',
  tags: '标签',
  rss: 'RSS',
  repo: '源码地址',
  status: '状态',
  period: '时间',
  heading: '小节标题',
  body: '内容',
  creator: '作者 / 导演 / 艺人',
  type: '类型',
  rating: '评分',
  note: '短评',
  cover: '封面',
  date: '日期',
  version: '版本',
  groups: '分组',
  items: '条目',
  sections: '小节',
  entries: '记录',
}

function fieldLabel(path: string) {
  if (LABELS[path]) return LABELS[path]
  const match = /^(navigation|social|footer\.links)\.(\d+)\.(label|href|platform)$/.exec(path)
  if (match) {
    const section = match[1] === 'navigation' ? '导航' : match[1] === 'social' ? '社交链接' : '页脚链接'
    const field = match[3] === 'label' ? '名称' : match[3] === 'href' ? '地址' : '平台'
    return `${section} ${Number(match[2]) + 1} · ${field}`
  }
  const pageMatch = /^pages\.(links|projects|now|library|resources|changelog)\.(.+)$/.exec(path)
  if (pageMatch) {
    const pageName = PAGE_NAMES[pageMatch[1] ?? ''] ?? pageMatch[1]
    const parts = (pageMatch[2] ?? '').split('.')
    const leaf = parts[parts.length - 1] ?? ''
    return `${pageName} · ${FIELD_NAMES[leaf] ?? leaf}`
  }
  return path
}

export function diffSiteSettings(before: SiteSettings, after: SiteSettings): SettingsChange[] {
  const oldValues = flatten(before)
  const newValues = flatten(after)
  const paths = new Set([...oldValues.keys(), ...newValues.keys()])
  const changes: SettingsChange[] = []
  for (const path of paths) {
    const oldValue = oldValues.get(path)
    const newValue = newValues.get(path)
    if (Object.is(oldValue, newValue)) continue
    changes.push({ path, label: fieldLabel(path), before: oldValue, after: newValue })
  }
  return changes
}

export function formatSettingValue(value: unknown): string {
  if (value === undefined || value === '') return '（空）'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}
