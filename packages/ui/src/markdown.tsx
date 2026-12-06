import React from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import {
  parseDirectives,
  parseGallery,
  type CalloutName,
  type GalleryItem,
} from './directives'
import { slugifyHeading, textOf } from './headings'

const sanitizeSchema = {
  ...defaultSchema,
  clobberPrefix: 'nf-',
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'div',
    'span',
    'details',
    'summary',
  ],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] ?? [])],
    code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-./]],
    div: [...(defaultSchema.attributes?.div ?? []), 'align', ['className', /^legacy-note$/]],
    img: [...(defaultSchema.attributes?.img ?? []), 'align', 'width', 'height', 'loading'],
    span: [...(defaultSchema.attributes?.span ?? [])],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ['http', 'https', 'mailto'],
    src: ['http', 'https'],
  },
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
  h2({ children }) {
    return <h2 id={slugifyHeading(textOf(children))}>{children}</h2>
  },
  h3({ children }) {
    return <h3 id={slugifyHeading(textOf(children))}>{children}</h3>
  },
}

/** Raw-Markdown renderer with the allowlist sanitizer; no wrapper element. */
function MarkdownBody({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema]]}
      components={components}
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

function Callout({ name, title, content }: { name: CalloutName; title: string; content: string }) {
  return (
    <div className={`nf-callout nf-callout--${name}`} role="note">
      <div className="nf-callout-head">
        <span className="nf-callout-kind">{CALLOUT_LABELS[name]}</span>
        {title ? <span className="nf-callout-title">{title}</span> : null}
      </div>
      <div className="nf-callout-body">
        <MarkdownBody content={content} />
      </div>
    </div>
  )
}

function DetailsBlock({ title, content }: { title: string; content: string }) {
  return (
    <details className="nf-details">
      <summary>{title || '展开详情'}</summary>
      <div className="nf-details-body">
        <MarkdownBody content={content} />
      </div>
    </details>
  )
}

function Gallery({ title, items, fallback }: { title: string; items: GalleryItem[]; fallback: string }) {
  if (items.length === 0) {
    return (
      <div className="nf-gallery nf-gallery--empty">
        {title ? <p className="nf-gallery-title">{title}</p> : null}
        <MarkdownBody content={fallback} />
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
export function Markdown({ children, galleryComponent: GalleryComponent = Gallery }: {
  children: string
  galleryComponent?: typeof Gallery
}) {
  const segments = parseDirectives(children)
  const hasDirectives = segments.some((segment) => segment.kind === 'directive')
  if (!hasDirectives) {
    return (
      <div className="prose">
        <MarkdownBody content={children} />
      </div>
    )
  }
  return (
    <div className="prose">
      {segments.map((segment, index) => {
        if (segment.kind === 'markdown') {
          return <MarkdownBody key={index} content={segment.content} />
        }
        if (segment.name === 'gallery') {
          return (
            <GalleryComponent
              key={index}
              title={segment.title}
              items={parseGallery(segment.content)}
              fallback={segment.content}
            />
          )
        }
        if (segment.name === 'details') {
          return <DetailsBlock key={index} title={segment.title} content={segment.content} />
        }
        return <Callout key={index} name={segment.name} title={segment.title} content={segment.content} />
      })}
    </div>
  )
}
