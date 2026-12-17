export interface CodeFenceInfo {
  /** Normalised fence language used for highlighting (empty when omitted). */
  language: string
  /** Optional filename/title annotated in the fence info string. */
  filename: string
}

export interface CodeLanguageMeta {
  id: string
  label: string
  color: string
  foreground: string
  glyph: string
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

interface LanguageDefinition {
  label: string
  color: string
  foreground?: string
  glyph: string
}

const LANGUAGES: Record<string, LanguageDefinition> = {
  typescript: { label: 'TypeScript', color: '#3178c6', glyph: 'TS' },
  tsx: { label: 'TSX', color: '#3178c6', glyph: 'TX' },
  javascript: { label: 'JavaScript', color: '#f0db4f', foreground: '#151515', glyph: 'JS' },
  jsx: { label: 'JSX', color: '#f0db4f', foreground: '#151515', glyph: 'JX' },
  python: { label: 'Python', color: '#3776ab', glyph: 'PY' },
  go: { label: 'Go', color: '#00add8', glyph: 'GO' },
  rust: { label: 'Rust', color: '#b7410e', glyph: 'RS' },
  shell: { label: 'Shell', color: '#4eaa25', glyph: '>_' },
  powershell: { label: 'PowerShell', color: '#5391fe', glyph: 'PS' },
  html: { label: 'HTML', color: '#e34f26', glyph: '<>' },
  xml: { label: 'XML', color: '#e34f26', glyph: '<>' },
  css: { label: 'CSS', color: '#1572b6', glyph: '{}' },
  scss: { label: 'SCSS', color: '#cf649a', glyph: 'SC' },
  less: { label: 'Less', color: '#1d365d', glyph: 'LE' },
  json: { label: 'JSON', color: '#8b949e', foreground: '#151515', glyph: '{}' },
  yaml: { label: 'YAML', color: '#cb171e', glyph: 'Y' },
  toml: { label: 'TOML', color: '#9c4121', glyph: 'TM' },
  markdown: { label: 'Markdown', color: '#6b7280', glyph: 'M↓' },
  sql: { label: 'SQL', color: '#00758f', glyph: 'SQ' },
  c: { label: 'C', color: '#a8b9cc', foreground: '#151515', glyph: 'C' },
  cpp: { label: 'C++', color: '#00599c', glyph: 'C+' },
  csharp: { label: 'C#', color: '#239120', glyph: 'C#' },
  java: { label: 'Java', color: '#b07219', glyph: 'JV' },
  kotlin: { label: 'Kotlin', color: '#7f52ff', glyph: 'KT' },
  swift: { label: 'Swift', color: '#f05138', glyph: 'SW' },
  ruby: { label: 'Ruby', color: '#cc342d', glyph: 'RB' },
  php: { label: 'PHP', color: '#777bb4', glyph: 'PH' },
  dockerfile: { label: 'Dockerfile', color: '#2496ed', glyph: 'DK' },
  nginx: { label: 'Nginx', color: '#009639', glyph: 'NG' },
  lua: { label: 'Lua', color: '#2c2d72', glyph: 'LU' },
  r: { label: 'R', color: '#276dc3', glyph: 'R' },
  dart: { label: 'Dart', color: '#0175c2', glyph: 'DA' },
  elixir: { label: 'Elixir', color: '#6e4a7e', glyph: 'EX' },
  scala: { label: 'Scala', color: '#c22d40', glyph: 'SL' },
  diff: { label: 'Diff', color: '#22c55e', glyph: '±' },
  ini: { label: 'INI', color: '#6b7280', glyph: 'INI' },
  makefile: { label: 'Makefile', color: '#6d4c41', glyph: 'MK' },
  mermaid: { label: 'Mermaid', color: '#ff3670', glyph: 'MM' },
  text: { label: 'Text', color: '#4b5563', glyph: 'TX' },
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
  const definition = LANGUAGES[id]
  if (definition) {
    return {
      id,
      label: definition.label,
      color: definition.color,
      foreground: definition.foreground ?? '#ffffff',
      glyph: definition.glyph,
    }
  }
  return {
    id: id || 'text',
    label: raw ? raw.replace(/[^\w+#.-]+/g, '').slice(0, 24) || 'Code' : 'Text',
    color: '#4b5563',
    foreground: '#ffffff',
    glyph: '</>',
  }
}
