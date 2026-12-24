import type { CSSProperties, ReactNode } from 'react'

export type EditorMode = 'instant' | 'source' | 'split' | 'preview'

export type EditorBlockKind =
  | 'paragraph'
  | 'heading'
  | 'code'
  | 'directive'
  | 'quote'
  | 'list'
  | 'table'
  | 'math'
  | 'hr'

export interface EditorBlock {
  id: string
  index: number
  kind: EditorBlockKind
  /** Offset of the first character of the block in the canonical LF source. */
  start: number
  /** Exclusive offset of the last character of the block (trailing newlines excluded). */
  end: number
  /** 1-based inclusive source line numbers. */
  lineStart: number
  lineEnd: number
  text: string
  headingLevel?: number
  directiveName?: string
  language?: string
}

export interface PreviewRenderContext {
  source: string
  blocks: EditorBlock[]
  /** Render one block through the adapter's public Markdown pipeline (no wrapper). */
  renderBlock: (block: EditorBlock) => ReactNode
  /** Render one block wrapped with a stable scroll-sync anchor. */
  renderAnchoredBlock: (block: EditorBlock, options?: { className?: string }) => ReactNode
  /** Render all blocks wrapped with scroll-sync anchors. */
  renderAnchoredBlocks: () => ReactNode[]
  /** Render a list of anchored blocks directly; useful inside `.prose` containers. */
  renderBlockList: () => ReactNode
}

export interface EditorUploadResult {
  url: string
  alt?: string
  title?: string
}

export interface EditorLabels {
  toolbar: string
  heading1: string
  heading2: string
  heading3: string
  bold: string
  italic: string
  strike: string
  inlineCode: string
  codeBlock: string
  quote: string
  bulletList: string
  orderedList: string
  taskList: string
  link: string
  image: string
  table: string
  divider: string
  undo: string
  redo: string
  editBlock: string
  done: string
  cancel: string
  livePreview: string
  addBlock: string
  emptyDocument: string
  sourcePlaceholder: string
  blockPlaceholder: string
  preview: string
  source: string
  uploading: string
  uploaded: (count: number) => string
  uploadFailed: string
  imageTooLarge: string
  imageType: string
  syncScrollOn: string
  syncScrollOff: string
  fullscreen: string
  exitFullscreen: string
}

/**
 * Host application adapter. Everything domain-specific — Markdown rendering,
 * template chrome, image upload and labels — is injected here so another blog
 * can reuse the editor without depending on Northframe internals.
 */
export interface EditorAdapter {
  /** Stable adapter id, e.g. "northframe" or "my-blog". */
  id: string
  /**
   * Render a complete, self-contained Markdown block through the host's public
   * renderer. Blocks passed here are whole fenced code blocks, directives,
   * lists, tables or paragraphs, so directive-aware pipelines work unchanged.
   */
  renderMarkdown?: (markdown: string) => ReactNode
  /** Preferred per-block render hook; falls back to renderMarkdown. */
  renderBlock?: (block: EditorBlock) => ReactNode
  /**
   * Optional full-template preview. Use the supplied render helpers so the
   * editor can keep source/preview scroll synchronization working.
   */
  renderPreview?: (context: PreviewRenderContext) => ReactNode
  /** Upload one image and return its public URL. */
  uploadImage?: (file: File) => Promise<EditorUploadResult>
  /** Maximum accepted image size in bytes (default 12 MiB). */
  maxImageBytes?: number
  /** Accepted image MIME types. */
  acceptedImageTypes?: string[]
  /** Localized strings supplied by the host application. */
  labels?: Partial<EditorLabels>
  /** Additional class name for the editor root. */
  className?: string
  /** CSS custom properties / inline style applied to the editor root. */
  style?: CSSProperties
}
