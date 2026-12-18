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

function fieldLabel(path: string) {
  if (LABELS[path]) return LABELS[path]
  const match = /^(navigation|social|footer\.links)\.(\d+)\.(label|href)$/.exec(path)
  if (match) {
    const section = match[1] === 'navigation' ? '导航' : match[1] === 'social' ? '社交链接' : '页脚链接'
    return `${section} ${Number(match[2]) + 1} · ${match[3] === 'label' ? '名称' : '地址'}`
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
