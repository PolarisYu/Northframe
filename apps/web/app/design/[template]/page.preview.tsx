import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { designPreviewsEnabled, getTemplatePreview, templatePreviews } from '../../../lib/design'
import { TemplateShell } from '../../../components/design/template-shell'
import { TemplateRenderer } from '../../../components/design/template-renderer'

export const dynamicParams = false

export function generateStaticParams() {
  if (!designPreviewsEnabled) return []
  return templatePreviews.map((template) => ({ template: template.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ template: string }> }): Promise<Metadata> {
  const { template: slug } = await params
  const template = getTemplatePreview(slug)
  return template ? { title: `${template.title} · 版式实验室` } : {}
}

export default async function TemplatePreviewPage({ params }: { params: Promise<{ template: string }> }) {
  const { template: slug } = await params
  if (!designPreviewsEnabled) notFound()
  const template = getTemplatePreview(slug)
  if (!template) notFound()
  return (
    <TemplateShell template={template}>
      <TemplateRenderer template={template.slug} />
    </TemplateShell>
  )
}
