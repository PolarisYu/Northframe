export interface CodeFenceInfo {
  /** Normalised fence language used for highlighting (empty when omitted). */
  language: string
  /** Optional filename/title annotated in the fence info string. */
  filename: string
}

export interface CodeLanguageMeta {
  id: string
  label: string
}

function cleanFilename(raw: string) {
  const value = raw.trim().replace(/^["']|["']$/g, '')
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return ''
  return value.slice(0, 200)
}

/**
 * Parse a Markdown code fence info string. Supported filename annotations:
 *   ```ts title="src/app.ts"
 *   ```ts filename=deploy.sh
 *   ```ts src/app.ts
 *   ```ts:src/app.ts
 *   ```ts Dockerfile
 */
export function parseCodeFenceInfo(
  rawLang: string | null | undefined,
  rawMeta: string | null | undefined,
): CodeFenceInfo {
  const langToken = (rawLang ?? '').trim()
  const meta = (rawMeta ?? '').trim()
  let head = ''
  let rest = ''
  if (langToken) {
    const space = /\s/.exec(langToken)
    if (space) {
      head = langToken.slice(0, space.index)
      rest = `${langToken.slice(space.index).trim()} ${meta}`.trim()
    } else if (langToken.includes('=') && !langToken.includes(':')) {
      // A fence whose info starts with `title="..."` has no language token.
      head = ''
      rest = `${langToken} ${meta}`.trim()
    } else {
      head = langToken
      rest = meta
    }
  } else {
    rest = meta
  }

  let filename = ''
  let language = head
  if (language.includes(':')) {
    const index = language.indexOf(':')
    filename = cleanFilename(language.slice(index + 1))
    language = language.slice(0, index)
  }
  language = language.trim().toLowerCase()
  if (!/^[a-z0-9+#._-]+$/.test(language)) language = ''

  if (!filename && rest) {
    const keyed = /(?:^|\s)(?:filename|file|title|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i.exec(rest)
    if (keyed) {
      filename = cleanFilename(keyed[1] ?? keyed[2] ?? keyed[3] ?? '')
    } else {
      const bare = /(?:^|\s)([A-Za-z0-9_./@-]+)(?=\s|$)/.exec(rest)
      const candidate = bare?.[1] ?? ''
      if (candidate && (/[./]/.test(candidate) || /^[A-Z]/.test(candidate))) {
        filename = cleanFilename(candidate)
      }
    }
  }

  return {
    language: language || '',
    filename,
  }
}

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: 'TypeScript',
  tsx: 'TSX',
  javascript: 'JavaScript',
  jsx: 'JSX',
  python: 'Python',
  go: 'Go',
  rust: 'Rust',
  shell: 'Shell',
  powershell: 'PowerShell',
  html: 'HTML',
  xml: 'XML',
  css: 'CSS',
  scss: 'SCSS',
  less: 'Less',
  json: 'JSON',
  yaml: 'YAML',
  toml: 'TOML',
  markdown: 'Markdown',
  sql: 'SQL',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  java: 'Java',
  kotlin: 'Kotlin',
  swift: 'Swift',
  ruby: 'Ruby',
  php: 'PHP',
  dockerfile: 'Dockerfile',
  nginx: 'Nginx',
  lua: 'Lua',
  r: 'R',
  dart: 'Dart',
  elixir: 'Elixir',
  scala: 'Scala',
  diff: 'Diff',
  ini: 'INI',
  makefile: 'Makefile',
  mermaid: 'Mermaid',
  text: 'Text',
}

const ALIASES: Record<string, string> = {
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'jsx',
  mjs: 'javascript',
  cjs: 'javascript',
  py: 'python',
  python: 'python',
  py3: 'python',
  golang: 'go',
  go: 'go',
  rs: 'rust',
  rust: 'rust',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  shell: 'shell',
  console: 'shell',
  ps: 'powershell',
  ps1: 'powershell',
  powershell: 'powershell',
  html: 'html',
  htm: 'html',
  xml: 'xml',
  svg: 'xml',
  css: 'css',
  scss: 'scss',
  sass: 'scss',
  less: 'less',
  json: 'json',
  jsonc: 'json',
  json5: 'json',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  md: 'markdown',
  mdx: 'markdown',
  markdown: 'markdown',
  sql: 'sql',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  csharp: 'csharp',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  kotlin: 'kotlin',
  swift: 'swift',
  rb: 'ruby',
  ruby: 'ruby',
  php: 'php',
  docker: 'dockerfile',
  dockerfile: 'dockerfile',
  nginx: 'nginx',
  lua: 'lua',
  r: 'r',
  dart: 'dart',
  ex: 'elixir',
  exs: 'elixir',
  elixir: 'elixir',
  scala: 'scala',
  diff: 'diff',
  patch: 'diff',
  ini: 'ini',
  conf: 'ini',
  cfg: 'ini',
  properties: 'ini',
  make: 'makefile',
  makefile: 'makefile',
  mermaid: 'mermaid',
  text: 'text',
  txt: 'text',
  plain: 'text',
  plaintext: 'text',
}

export function codeLanguageMeta(rawLanguage: string | null | undefined): CodeLanguageMeta {
  const raw = (rawLanguage ?? '').trim().toLowerCase()
  const id = raw ? ALIASES[raw] ?? raw : 'text'
  const label = LANGUAGE_LABELS[id]
    ?? (raw ? raw.replace(/[^\w+#.-]+/g, '').slice(0, 24) || 'Code' : 'Text')
  return { id, label }
}
