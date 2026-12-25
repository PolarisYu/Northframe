export const APP_VERSION = '0.1.0-beta.4'
export const EDITOR_VERSION = '0.1.0'

export type VersionLogoId =
  | 'northframe'
  | 'editor'
  | 'react'
  | 'next'
  | 'fastify'
  | 'vite'
  | 'typescript'
  | 'node'
  | 'sqlite'
  | 'zod'
  | 'yaml'
  | 'katex'
  | 'mermaid'
  | 'unified'
  | 'highlight'
  | 'sharp'
  | 'mcp'
  | 'pixelarticons'
  | 'opencode'
  | 'tooling'

export interface VersionLink {
  label: string
  url: string
}

export interface VersionProduct {
  id: string
  logo: VersionLogoId
  name: string
  packageName: string
  version: string
  license: string
  tagline: string
  description: string
  highlights: string[]
  links: VersionLink[]
}

export interface VersionPackage {
  name: string
  version: string
  role: string
}

export interface VersionOssProject {
  id: string
  logo: VersionLogoId
  name: string
  version: string
  license: string
  role: string
  description: string
  url: string
}

export interface VersionReferenceProject {
  id: string
  name: string
  monogram: string
  color: string
  license: string
  status: string
  description: string
  url: string
}

export const VERSION_PRODUCTS: VersionProduct[] = [
  {
    id: 'northframe',
    logo: 'northframe',
    name: 'Northframe',
    packageName: 'northframe · @northframe/web / service / admin',
    version: APP_VERSION,
    license: 'MIT',
    tagline: '内容优先的个人博客发布与运维系统',
    description: 'Next.js 静态公开站 + Fastify/SQLite 服务 + React 管理后台。以 Markdown 文件为唯一事实源，公开页面构建时静态导出，后台提供写作、媒体、评论、站点设置、发布回滚、备份恢复、统计与审计。',
    highlights: [
      '公开/草稿/私有内容目录隔离与构建期金丝雀扫描',
      '五套文章模板壳与 `:::` 指令、Gallery、KaTeX、Mermaid',
      '统一文章/草稿工作台与可回滚的静态发布管线',
      '可选 TOTP、Passkey、OIDC、MCP 与聚合统计',
    ],
    links: [
      { label: '源码仓库', url: 'https://github.com/PolarisYu/Northframe' },
      { label: 'README', url: 'https://github.com/PolarisYu/Northframe/blob/main/README.md' },
      { label: 'MIT 许可证', url: 'https://github.com/PolarisYu/Northframe/blob/main/LICENSE' },
    ],
  },
  {
    id: 'editor',
    logo: 'editor',
    name: 'Northframe Editor',
    packageName: '@northframe/editor',
    version: EDITOR_VERSION,
    license: 'MIT',
    tagline: '块感知、源码偏移无损的独立 Markdown 编辑器',
    description: '为长文写作设计的独立编辑器内核，不引用任何 Northframe 业务模块。宿主通过 EditorAdapter 注入 Markdown 渲染、公开模板预览、图片上传与主题变量；支持即时/源码/双栏/只读预览四种模式。',
    highlights: [
      'Typora 式原位内联编辑：Enter 拆分、Backspace 合并、Escape 回退',
      '双栏软换行源码 + 共享公开模板预览与锚点双向同步滚动',
      '无损语法高亮、`:::` 指令/Gallery 图注、粘贴/拖拽上传',
      'IndexedDB 本地恢复、front matter 隔离与导出复用的适配器 API',
    ],
    links: [
      { label: '包文档', url: 'https://github.com/PolarisYu/Northframe/blob/main/packages/editor/README.md' },
      { label: '架构记录', url: 'https://github.com/PolarisYu/Northframe/blob/main/docs/NORTHFRAME_EDITOR.md' },
      { label: '源码目录', url: 'https://github.com/PolarisYu/Northframe/tree/main/packages/editor' },
      { label: 'MIT 许可证', url: 'https://github.com/PolarisYu/Northframe/blob/main/LICENSE' },
    ],
  },
]

export const VERSION_PACKAGES: VersionPackage[] = [
  { name: '@northframe/editor', version: EDITOR_VERSION, role: '块感知 Markdown 编辑器内核' },
  { name: '@northframe/article-view', version: '0.1.0', role: '五套共享文章模板壳' },
  { name: '@northframe/ui', version: APP_VERSION, role: '设计 tokens、组件 CSS 与 Markdown 渲染器' },
  { name: '@northframe/content', version: APP_VERSION, role: '内容/站点设置 Zod schema 与加载器' },
  { name: '@northframe/admin', version: APP_VERSION, role: 'React 管理后台 SPA' },
  { name: '@northframe/service', version: APP_VERSION, role: 'Fastify API、静态托管与 SQLite 状态' },
  { name: '@northframe/web', version: APP_VERSION, role: 'Next.js 静态公开站' },
]

export const VERSION_OSS_PROJECTS: VersionOssProject[] = [
  {
    id: 'react',
    logo: 'react',
    name: 'React / React DOM',
    version: '19.3.1',
    license: 'MIT',
    role: 'UI 与编辑器组件渲染',
    description: '管理后台、公开站交互组件与编辑器适配器的组件运行时。',
    url: 'https://github.com/facebook/react',
  },
  {
    id: 'next',
    logo: 'next',
    name: 'Next.js',
    version: '16.5.0',
    license: 'MIT',
    role: '公开静态站点',
    description: '公开站的静态导出、路由、元数据与 RSC payload 规范化输入。',
    url: 'https://github.com/vercel/next.js',
  },
  {
    id: 'fastify',
    logo: 'fastify',
    name: 'Fastify',
    version: '5.12.8',
    license: 'MIT',
    role: 'API 与静态托管服务',
    description: '单服务 Host 隔离、认证 API、媒体托管、发布与备份接口；搭配 @fastify/cookie、static、multipart、formbody。',
    url: 'https://github.com/fastify/fastify',
  },
  {
    id: 'vite',
    logo: 'vite',
    name: 'Vite',
    version: '8.4.1',
    license: 'MIT',
    role: '管理后台开发与构建',
    description: '后台 React SPA 的开发服务器与生产构建，搭配 @vitejs/plugin-react 6.3.1。',
    url: 'https://github.com/vitejs/vite',
  },
  {
    id: 'typescript',
    logo: 'typescript',
    name: 'TypeScript',
    version: '5.9.3',
    license: 'Apache-2.0',
    role: '类型系统与静态检查',
    description: '全工作区统一的严格类型检查（`npm run typecheck`）。',
    url: 'https://github.com/microsoft/TypeScript',
  },
  {
    id: 'node',
    logo: 'node',
    name: 'Node.js',
    version: '24.x',
    license: 'MIT',
    role: '服务运行时与内置 SQLite',
    description: '使用 Node.js 24 内置 `node:sqlite` 与 `node:crypto`，不需要 Redis 或 PostgreSQL。',
    url: 'https://github.com/nodejs/node',
  },
  {
    id: 'sqlite',
    logo: 'sqlite',
    name: 'SQLite',
    version: 'via node:sqlite',
    license: 'Public Domain',
    role: '聚合状态与事务存储',
    description: '保存阅读计数、评论、会话、审计、MCP Token 与发布/备份元数据，启用 WAL 与参数化语句。',
    url: 'https://www.sqlite.org/',
  },
  {
    id: 'zod',
    logo: 'zod',
    name: 'Zod',
    version: '4.6.7',
    license: 'MIT',
    role: '运行时 schema 校验',
    description: '文章 front matter、站点设置、API 请求与配置的严格校验。',
    url: 'https://github.com/colinhacks/zod',
  },
  {
    id: 'yaml',
    logo: 'yaml',
    name: 'YAML',
    version: '2.9.1',
    license: 'ISC',
    role: 'YAML 解析与序列化',
    description: 'front matter 与 `site.yaml` 的严格 YAML 读写，拒绝重复键与不安全结构。',
    url: 'https://github.com/eemeli/yaml',
  },
  {
    id: 'katex',
    logo: 'katex',
    name: 'KaTeX',
    version: '0.19.1',
    license: 'MIT',
    role: '数学公式渲染',
    description: '服务端 Markdown 渲染与后台预览中的行内/块级公式，使用显式本地样式与 `trust: false` 策略。',
    url: 'https://github.com/KaTeX/KaTeX',
  },
  {
    id: 'mermaid',
    logo: 'mermaid',
    name: 'Mermaid',
    version: '12.4.1',
    license: 'MIT',
    role: '流程图与图表渲染',
    description: '文章内 Mermaid 代码块在浏览器端按需渲染为 SVG，按主题调整配色。',
    url: 'https://github.com/mermaid-js/mermaid',
  },
  {
    id: 'unified',
    logo: 'unified',
    name: 'Unified / Remark / Rehype',
    version: 'unified 11.0.5',
    license: 'MIT',
    role: 'Markdown AST 与安全渲染管线',
    description: 'react-markdown、remark-gfm、remark-math、rehype-sanitize、rehype-raw、rehype-highlight、hast-util 等共享渲染与白名单清洗管线。',
    url: 'https://github.com/unifiedjs/unified',
  },
  {
    id: 'highlight',
    logo: 'highlight',
    name: 'highlight.js / lowlight',
    version: '11.11.2 / 3.3.0',
    license: 'BSD-3-Clause / MIT',
    role: '代码块语法高亮',
    description: '通过 rehype-highlight 与 lowlight 输出带高亮 span 的代码块，配合本地语言 logo 与复制/折叠交互。',
    url: 'https://github.com/highlightjs/highlight.js',
  },
  {
    id: 'sharp',
    logo: 'sharp',
    name: 'sharp',
    version: '0.35.6',
    license: 'Apache-2.0',
    role: '图片解码与 WebP 管线',
    description: '服务端校验真实图片字节并转换为内容寻址 WebP，生成派生图，移除 EXIF 元数据。',
    url: 'https://github.com/lovell/sharp',
  },
  {
    id: 'mcp',
    logo: 'mcp',
    name: '@modelcontextprotocol/sdk',
    version: '1.32.2',
    license: 'MIT',
    role: '可选 MCP 协议实现',
    description: '无状态 Streamable HTTP MCP 端点、协议版本校验与工具调度，默认关闭且需人工审批发布/回滚。',
    url: 'https://github.com/modelcontextprotocol/typescript-sdk',
  },
  {
    id: 'pixelarticons',
    logo: 'pixelarticons',
    name: 'Pixelarticons',
    version: '2.4.2',
    license: 'MIT',
    role: '动态背景像素图标',
    description: '54 枚 24×24 像素图标用于公开站 Pixel Macintosh 动态背景的图标场与窗口绘制。',
    url: 'https://github.com/halfmage/pixelarticons',
  },
  {
    id: 'opencode',
    logo: 'opencode',
    name: 'OpenCode file-type icons',
    version: '38 icons',
    license: 'MIT',
    role: '代码块语言图标',
    description: '代码块标题栏使用的无边框本地 SVG 语言/文件图标集。',
    url: 'https://github.com/anomalyco/opencode',
  },
  {
    id: 'tooling',
    logo: 'tooling',
    name: 'esbuild / tsx / concurrently',
    version: '0.28.2 / 4.23.15 / 10.1.0',
    license: 'MIT',
    role: '服务打包与开发脚本',
    description: '服务端 esbuild 打包、TypeScript/TSX 脚本执行与本地多进程开发启动。',
    url: 'https://github.com/evanw/esbuild',
  },
]

export const VERSION_REFERENCE_PROJECTS: VersionReferenceProject[] = [
  {
    id: 'nextme',
    name: 'NextMe',
    monogram: 'NM',
    color: '#1f6f5c',
    license: 'Apache-2.0',
    status: '架构灵感',
    description: '参考静态 Next.js 发布、本地内容、构建期资源、RSS/Sitemap 与轻量交互；未复制个人内容或品牌。',
    url: 'https://github.com/hamster1963/NextMe',
  },
  {
    id: 'vditor',
    name: 'Vditor',
    monogram: 'V',
    color: '#cf6f1d',
    license: 'MIT',
    status: '交互蓝本 · 已移除依赖',
    description: '即时/分屏模式、工具栏与上传交互参考；当前 Northframe Editor 为独立块感知实现，已移除 Vditor 资源。',
    url: 'https://github.com/Vanessa219/vditor',
  },
  {
    id: 'cherry',
    name: 'Cherry Markdown',
    monogram: 'C',
    color: '#c43b4c',
    license: 'Apache-2.0',
    status: '早期评审 · 已移除',
    description: '早期评估其移动端特性、公式与工具栏；源码、CSS 与依赖已移除。',
    url: 'https://github.com/Tencent/cherry-markdown',
  },
  {
    id: 'codemirror',
    name: 'CodeMirror 6',
    monogram: 'CM',
    color: '#3f6c9e',
    license: 'MIT',
    status: '早期原型 · 已移除',
    description: '早期源码编辑器原型，后由独立 Northframe Editor 与无损语法高亮覆盖层取代。',
    url: 'https://github.com/codemirror/dev',
  },
  {
    id: 'silverbullet',
    name: 'SilverBullet',
    monogram: 'SB',
    color: '#5a5a57',
    license: 'MIT',
    status: '交互参考',
    description: '研究 Markdown 文件编辑、离线架构与轻量交互；未导入服务端或运行时实现。',
    url: 'https://github.com/silverbulletmd/silverbullet',
  },
  {
    id: 'milkdown',
    name: 'Milkdown',
    monogram: 'M',
    color: '#7752c9',
    license: 'MIT',
    status: '方案评审',
    description: '评估插件化 ProseMirror WYSIWYG 与 Markdown 生态；最终未采用。',
    url: 'https://github.com/Milkdown/milkdown',
  },
  {
    id: 'joplin',
    name: 'Joplin',
    monogram: 'J',
    color: '#27567b',
    license: 'Mixed / per-component',
    status: '行为研究',
    description: '研究移动端编辑、离线数据、同步与冲突行为；未复制代码。',
    url: 'https://github.com/laurent22/joplin',
  },
  {
    id: 'hedgedoc',
    name: 'HedgeDoc',
    monogram: 'H',
    color: '#3b8f5b',
    license: 'AGPL-3.0',
    status: '交互参考',
    description: '仅作为协作 Markdown 交互参考；未复制实现。',
    url: 'https://github.com/hedgedoc/hedgedoc',
  },
  {
    id: 'rehype-mermaid',
    name: 'rehype-mermaid',
    monogram: 'RM',
    color: '#2a7f8f',
    license: 'MIT',
    status: '方案评审',
    description: '评估构建期 Mermaid 渲染与图片输出路径；未作为当前依赖引入。',
    url: 'https://github.com/remcohaszing/rehype-mermaid',
  },
]
