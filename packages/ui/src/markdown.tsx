import React from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeHighlight from 'rehype-highlight'
import katex from 'katex'
import { fromHtmlIsomorphic } from 'hast-util-from-html-isomorphic'
import { common as defaultHighlightLanguages, type LanguageFn } from 'lowlight'
import { visit } from 'unist-util-visit'
import { CodeBlock } from './code-block'
import { parseCodeFenceInfo } from './code-meta'
import { MermaidDiagram } from './mermaid'
import {
  parseGallery,
  type CalloutName,
  type GalleryItem,
} from './directives'
import { fragmentHeadings, prepareMarkdown, type DocumentHeading } from './headings'

const sanitizeSchema = {
  ...defaultSchema,
  clobberPrefix: 'nf-',
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'div',
    'span',
    'details',
    'summary',
    'figure',
    'figcaption',
  ],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] ?? [])],
    code: [
      ['className', /^language-./, /^hljs$/, /^math-(?:inline|display)$/],
      ['dataLanguage', /^[a-z0-9+#._-]{1,32}$/i],
      ['dataFilename', /^[^\u0000-\u001f\u007f]{1,200}$/],
    ],
    div: [...(defaultSchema.attributes?.div ?? []), 'align', ['className', /^legacy-note$/, /^math$/, /^math-display$/]],
    img: [...(defaultSchema.attributes?.img ?? []), 'align', 'width', 'height', 'loading'],
    span: [...(defaultSchema.attributes?.span ?? []), ['className', /^hljs-/, /^math-(?:inline|display)$/]],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ['http', 'https', 'mailto'],
    src: ['http', 'https'],
  },
}

interface MathNode {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: MathNode[]
  value?: string
}

function hasMathClass(node: MathNode, name: string) {
  const classes = node.properties?.className
  return Array.isArray(classes) && classes.includes(name)
}

function mathText(node: MathNode): string {
  if (node.type === 'text') return node.value ?? ''
  return (node.children ?? []).map(mathText).join('')
}

function escapeMathSource(value: string) {
  return value.replace(/[&<>"]/g, (character) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character] ?? character
  ))
}

function renderMath(value: string, displayMode: boolean): MathNode[] {
  let html: string
  try {
    html = katex.renderToString(value, { displayMode, throwOnError: true, trust: false })
  } catch {
    try {
      html = katex.renderToString(value, { displayMode, throwOnError: false, strict: 'ignore', trust: false })
    } catch {
      html = `<span class="katex-error">${escapeMathSource(value)}</span>`
    }
  }
  return fromHtmlIsomorphic(html, { fragment: true }).children as unknown as MathNode[]
}

/**
 * Render remark-math nodes with this package's KaTeX version. Using a local
 * plugin keeps the markup and the loaded KaTeX stylesheet on one version.
 */
function rehypeKatex() {
  return (tree: MathNode) => {
    const transform = (container: MathNode) => {
      const children = container.children
      if (!children) return
      const output: MathNode[] = []
      for (const child of children) {
        if (child.type !== 'element') { output.push(child); continue }
        if (child.tagName === 'pre') {
          const code = child.children?.length === 1 ? child.children[0] : undefined
          if (code?.type === 'element' && code.tagName === 'code' && hasMathClass(code, 'language-math')) {
            output.push(...renderMath(mathText(code), true))
            continue
          }
        }
        const display = hasMathClass(child, 'math-display')
        if (display || hasMathClass(child, 'math-inline')) {
          output.push(...renderMath(mathText(child), display))
          continue
        }
        transform(child)
        output.push(child)
      }
      children.splice(0, children.length, ...output)
    }
    transform(tree)
  }
}

interface CodeFenceNode {
  type: string
  lang?: string | null
  meta?: string | null
  data?: {
    hProperties?: Record<string, unknown>
    [key: string]: unknown
  }
}

/**
 * Move filename/language annotations out of fence metadata before highlighting,
 * so `title="app.ts"` is never mistaken for a grammar or rendered into the code.
 */
function remarkCodeMeta() {
  return (tree: unknown) => {
    visit(tree as never, 'code', (visited) => {
      const node = visited as unknown as CodeFenceNode
      const info = parseCodeFenceInfo(node.lang, node.meta)
      node.lang = info.language || null
      const data = node.data ?? (node.data = {})
      const properties = data.hProperties ?? {}
      if (info.language) properties.dataLanguage = info.language
      if (info.filename) properties.dataFilename = info.filename
      data.hProperties = properties
    })
  }
}

function textFromReactNode(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textFromReactNode).join('')
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return textFromReactNode(node.props.children)
  }
  return ''
}

function hastString(properties: Record<string, unknown> | undefined, keys: string[]) {
  if (!properties) return ''
  for (const key of keys) {
    const value = properties[key]
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value.map(String).join('')
  }
  return ''
}

const components: Components = {
  a({ href = '', children }) {
    const external = /^https?:\/\//i.test(href)
    return (
      <a href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>
        {children}
      </a>
    )
  },
  img({ src, alt = '', width, height }) {
    if (typeof src !== 'string') return null
    return <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
  },
  code({ className, children }) {
    return <code className={className}>{children}</code>
  },
  pre({ children, node }) {
    const first = React.Children.toArray(children)[0]
    if (!React.isValidElement(first)) return <pre>{children}</pre>
    const props = first.props as { className?: string; children?: React.ReactNode }
    const childNode = (node as { children?: Array<{ properties?: Record<string, unknown> }> } | undefined)
      ?.children?.[0]
    const properties = childNode?.properties
    const className = props.className ?? hastString(properties, ['className'])
    if (className.split(/\s+/).includes('language-mermaid')) {
      return <MermaidDiagram source={String(props.children ?? '').replace(/\n$/, '')} />
    }
    const annotatedLanguage = hastString(properties, ['dataLanguage', 'data-language'])
    const classLanguage = /(?:^|\s)language-([a-z0-9-]+)/i.exec(className)?.[1] ?? ''
    const language = annotatedLanguage || classLanguage || 'text'
    const filename = hastString(properties, ['dataFilename', 'data-filename'])
    const source = textFromReactNode(props.children).replace(/\n$/, '')
    return (
      <CodeBlock language={language} filename={filename} source={source}>
        {children}
      </CodeBlock>
    )
  },
  table({ children }) {
    return <div className="table-scroll"><table>{children}</table></div>
  },
}

type HighlightLanguages = Record<string, LanguageFn>

/** Raw-Markdown renderer with the allowlist sanitizer; no wrapper element. */
function MarkdownBody({ content, headings, languages = defaultHighlightLanguages }: {
  content: string
  headings?: DocumentHeading[] | undefined
  languages?: HighlightLanguages | undefined
}) {
  // Positions are relative to this fragment. IDs were allocated in document
  // order before rendering; assigning them after sanitization preserves the
  // existing public anchors without changing the sanitizer's clobber policy.
  const resolvedHeadings = headings ?? fragmentHeadings(content)
  const idsByLine = new Map(resolvedHeadings.map((heading) => [heading.line, heading.id]))
  const bodyComponents: Components = {
    ...components,
    h2({ node, children }) {
      return <h2 id={idsByLine.get(node?.position?.start.line ?? 0)}>{children}</h2>
    },
    h3({ node, children }) {
      return <h3 id={idsByLine.get(node?.position?.start.line ?? 0)}>{children}</h3>
    },
  }
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath, remarkCodeMeta]}
      rehypePlugins={[
        rehypeRaw,
        [rehypeHighlight, {
          languages,
          detect: true,
          plainText: ['text', 'txt', 'plaintext', 'mermaid', 'math'],
        }],
        [rehypeSanitize, sanitizeSchema],
        // KaTeX output is generated after sanitization. Each host loads the
        // KaTeX stylesheet and fonts; the private shell inlines them.
        [rehypeKatex, { throwOnError: false, trust: false }],
      ]}
      components={bodyComponents}
    >
      {content}
    </ReactMarkdown>
  )
}

const CALLOUT_LABELS: Record<CalloutName, string> = {
  tip: '提示',
  note: '说明',
  info: '信息',
  warning: '警告',
  danger: '危险',
  success: '成功',
}

function Callout({ name, title, content, headings, languages }: {
  name: CalloutName
  title: string
  content: string
  headings?: DocumentHeading[] | undefined
  languages?: HighlightLanguages | undefined
}) {
  return (
    <div className={`nf-callout nf-callout--${name}`} role="note">
      <div className="nf-callout-head">
        <span className="nf-callout-kind">{CALLOUT_LABELS[name]}</span>
        {title ? <span className="nf-callout-title">{title}</span> : null}
      </div>
      <div className="nf-callout-body">
        <MarkdownBody content={content} headings={headings} languages={languages} />
      </div>
    </div>
  )
}

function DetailsBlock({ title, content, headings, languages }: {
  title: string
  content: string
  headings?: DocumentHeading[] | undefined
  languages?: HighlightLanguages | undefined
}) {
  return (
    <details className="nf-details">
      <summary>{title || '展开详情'}</summary>
      <div className="nf-details-body">
        <MarkdownBody content={content} headings={headings} languages={languages} />
      </div>
    </details>
  )
}

function Gallery({ title, items, fallback, headings, languages }: {
  title: string
  items: GalleryItem[]
  fallback: string
  headings?: DocumentHeading[] | undefined
  languages?: HighlightLanguages | undefined
}) {
  if (items.length === 0) {
    return (
      <div className="nf-gallery nf-gallery--empty">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <MarkdownBody content={fallback} headings={headings} languages={languages} />
      </div>
    )
  }
  return (
    <div className="nf-gallery">
      {title ? <p className="nf-gallery-title">{title}</p> : null}
      <div className="nf-gallery-grid">
        {items.map((item, index) => (
          <figure key={`${item.src}-${index}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.src} alt={item.alt} loading="lazy" decoding="async" />
            {item.caption || item.alt ? <figcaption>{item.caption || item.alt}</figcaption> : null}
          </figure>
        ))}
      </div>
    </div>
  )
}

/**
 * The single public/private Markdown rendering pipeline.
 *
 * Set `bare` when a parent already provides the `.prose` container (for
 * example an editor preview that wraps individually anchored blocks inside a
 * template shell) so styled template selectors keep working without nested
 * `.prose` wrappers.
 */
export function Markdown({ children, galleryComponent: GalleryComponent = Gallery, highlightLanguages = defaultHighlightLanguages, bare = false }: {
  children: string
  galleryComponent?: typeof Gallery
  highlightLanguages?: HighlightLanguages | undefined
  bare?: boolean
}) {
  const { segments, headings } = prepareMarkdown(children)
  const hasDirectives = segments.some((segment) => segment.kind === 'directive')
  let content: React.ReactNode
  if (!hasDirectives) {
    content = <MarkdownBody content={children} headings={headings[0]} languages={highlightLanguages} />
  } else {
    content = segments.map((segment, index) => {
      if (segment.kind === 'markdown') {
        return <MarkdownBody key={index} content={segment.content} headings={headings[index]} languages={highlightLanguages} />
      }
      if (segment.name === 'gallery') {
        const items = parseGallery(segment.content)
        // Grammar functions are build-time only and must never cross the
        // client-component boundary used by the interactive photo gallery.
        if (items.length === 0) {
          return (
            <Gallery
              key={index}
              title={segment.title}
              items={items}
              fallback={segment.content}
              headings={headings[index]}
              languages={highlightLanguages}
            />
          )
        }
        return (
          <GalleryComponent
            key={index}
            title={segment.title}
            items={items}
            fallback={segment.content}
          />
        )
      }
      if (segment.name === 'details') {
        return <DetailsBlock key={index} title={segment.title} content={segment.content} headings={headings[index]} languages={highlightLanguages} />
      }
      return <Callout key={index} name={segment.name} title={segment.title} content={segment.content} headings={headings[index]} languages={highlightLanguages} />
    })
  }
  if (bare) return <>{content}</>
  return <div className="prose">{content}</div>
}
