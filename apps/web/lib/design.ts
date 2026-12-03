export const designPreviewsEnabled =
  process.env.NORTHFRAME_INCLUDE_DESIGN_PREVIEWS === 'true' ||
  (process.env.NODE_ENV === 'development' && process.env.NORTHFRAME_INCLUDE_DESIGN_PREVIEWS !== 'false')

export const templatePreviews = [
  {
    slug: 'metro-technical',
    title: 'Metro 技术长文',
    english: 'METRO TECHNICAL',
    description: '为硬件、软件和工程记录设计的清晰网格，强调代码、表格、图示与长文节奏。',
    index: '01',
  },
  {
    slug: 'editorial-serif',
    title: 'Serif 编辑排版',
    english: 'EDITORIAL SERIF',
    description: '更安静的衬线阅读体验，适合随笔、复盘和需要慢下来阅读的长文章。',
    index: '02',
  },
  {
    slug: 'swiss-research',
    title: 'Swiss 研究笔记',
    english: 'SWISS RESEARCH',
    description: '面向公式、研究数据、章节编号、宽表格和边注的理性信息架构。',
    index: '03',
  },
  {
    slug: 'photo-journal',
    title: '摄影集与画廊',
    english: 'PHOTO JOURNAL',
    description: '以照片叙事为主，支持单张大幅、成组照片、拍摄信息和全屏浏览。',
    index: '04',
  },
  {
    slug: 'project-log',
    title: '项目开发日志',
    english: 'PROJECT LOG',
    description: '把进度、里程碑、规格、问题与图片对比组织成可长期维护的项目档案。',
    index: '05',
  },
] as const

export type TemplateId = (typeof templatePreviews)[number]['slug']

export function getTemplatePreview(slug: string) {
  return templatePreviews.find((template) => template.slug === slug)
}
