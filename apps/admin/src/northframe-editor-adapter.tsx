import { Markdown } from '@northframe/ui/markdown'
import { NORTHFRAME_LABELS, type EditorAdapter, type EditorUploadResult } from '@northframe/editor'
import '@northframe/editor/styles.css'
import type { ArticlePreviewMetadata } from './article-document'
import { NorthframeEditorPreview } from './northframe-editor-preview'
import { uploadMedia } from './auth'

/** Build the Northframe adapter for the standalone editor package. */
export function createNorthframeEditorAdapter(options: {
  metadata: ArticlePreviewMetadata
  csrfToken: string
  uploadImage?: (file: File) => Promise<EditorUploadResult>
}): EditorAdapter {
  const { metadata, csrfToken } = options
  return {
    id: 'northframe',
    labels: NORTHFRAME_LABELS,
    renderMarkdown: (markdown) => <Markdown bare>{markdown}</Markdown>,
    renderPreview: (context) => <NorthframeEditorPreview metadata={metadata} context={context} />,
    uploadImage: options.uploadImage ?? (async (file) => {
      const uploaded = await uploadMedia(file, csrfToken)
      return { url: uploaded.url, alt: file.name.replace(/[[\]]/g, ' ').trim() }
    }),
    maxImageBytes: 12 * 1024 * 1024,
    acceptedImageTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'],
  }
}
