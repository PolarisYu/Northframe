import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'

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
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema]]}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
