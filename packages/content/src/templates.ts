export const ARTICLE_TEMPLATES = [
  'metro-technical',
  'editorial-serif',
  'swiss-research',
  'photo-journal',
  'project-log',
] as const

export type ArticleTemplateId = (typeof ARTICLE_TEMPLATES)[number]

export function isArticleTemplate(value: unknown): value is ArticleTemplateId {
  return typeof value === 'string' && (ARTICLE_TEMPLATES as readonly string[]).includes(value)
}
