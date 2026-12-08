import React from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import { common as defaultHighlightLanguages, type LanguageFn } from 'lowlight'
import { visit } from 'unist-util-visit'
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
    code: [['className', /^language-./, /^hljs$/, /^math-(?:inline|display)$/]],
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

/** Mark KaTeX block wrappers so MathML output can be laid out without CSS files. */
function rehypeMathDisplay() {
  return (tree: unknown) => {
    visit(tree as Parameters<typeof visit>[0], 'element', (node) => {
      const element = node as {
        tagName?: string
        properties?: { className?: unknown }
        children?: Array<{ type?: string; tagName?: string; properties?: { display?: unknown } }>
      }
      if (element.tagName !== 'span') return
      const classes = Array.isArray(element.properties?.className) ? element.properties.className as string[] : []
      if (!classes.includes('katex')) return
      const hasBlockMath = element.children?.some((child) => (
        child.type === 'element' && child.tagName === 'math' && child.properties?.display === 'block'
      ))
      if (hasBlockMath) element.properties!.className = [...classes, 'katex-display']
    })
  }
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
  pre({ children }) {
    const first = React.Children.toArray(children)[0]
    if (React.isValidElement(first)) {
      const props = first.props as { className?: string; children?: React.ReactNode }
      if (props.className?.split(/\s+/).includes('language-mermaid')) {
        return <MermaidDiagram source={String(props.children ?? '').replace(/\n$/, '')} />
      }
    }
    return <pre>{children}</pre>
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
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[
        rehypeRaw,
        [rehypeHighlight, {
          languages,
          detect: true,
          plainText: ['text', 'txt', 'plaintext', 'mermaid', 'math'],
        }],
        [rehypeSanitize, sanitizeSchema],
        // KaTeX output is generated after sanitization and uses native MathML,
        // so no external fonts or KaTeX stylesheet are required.
        [rehypeKatex, { output: 'mathml', throwOnError: false, trust: false }],
        rehypeMathDisplay,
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

/** The single public/private Markdown rendering pipeline. */
export function Markdown({ children, galleryComponent: GalleryComponent = Gallery, highlightLanguages = defaultHighlightLanguages }: {
  children: string
  galleryComponent?: typeof Gallery
  highlightLanguages?: HighlightLanguages | undefined
}) {
  const { segments, headings } = prepareMarkdown(children)
  const hasDirectives = segments.some((segment) => segment.kind === 'directive')
  if (!hasDirectives) {
    return (
      <div className="prose">
        <MarkdownBody content={children} headings={headings[0]} languages={highlightLanguages} />
      </div>
    )
  }
  return (
    <div className="prose">
      {segments.map((segment, index) => {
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
      })}
    </div>
  )
}
