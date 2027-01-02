# Northframe 开发手册

本文是后续开发者、coding agent 和新会话的主要接手文档。

- 最后核实日期：2027-01-02
- 文档语言：简体中文为事实基准；中英文 README 提供项目摘要
- 当前阶段：首个正式版 `v0.1.0` 已发布；`v0.1.1` 补丁已发布（2026-12-25，修复移动端公开站顶栏触摸导航后不自动收起），`v0.1.2` 补丁已发布并完成生产/演示部署（2026-12-31，修复编辑器双栏同步滚动预览顶部错位与即时渲染空新段落 Backspace 焦点回退），`v0.1.3` 补丁已发布并完成生产/演示部署（2027-01-02，优化长文章编辑器预览/目录/源码高亮与行号测量性能）
- 最高优先级约束：**未经项目所有者明确确认，不修改、重启、替换或关停现有服务**

开始工作前，同时阅读根目录 `AGENTS.md`、`README.md`、`SECURITY.md`、
`docs/DESIGN_SYSTEM.md` 和 `docs/ROADMAP.md`。修改 `apps/web` 时还必须阅读
`apps/web/AGENTS.md` 以及当前安装版 Next.js 在 `node_modules/next/dist/docs/`
中的相关指南。私有运维交接与本地环境脚本保留在仓库外/忽略目录中。

---

## 1. 项目身份与目标

Northframe 是博客发布引擎，站点显示名仍是 **Polari_S_tation**，两者不要混淆。
其设计参考是 NextMe 的内容组织和轻盈交互，视觉方向是 **Metro × NextMe**：
直角、网格、细线、强排版，同时保留阅读留白，不机械复刻 Windows 8。

### 产品目标

1. 公开文章尽可能静态化，阅读路径简单、快速、可缓存。
2. Markdown 是可独立迁移的唯一内容事实源，不把文章锁进数据库。
3. 私有后台提供桌面和移动端都可长期创作的编辑体验。
4. 正文准确支持技术文章、公式、Mermaid、摄影集和项目日志。
5. 不复制 VanBlog 二开版的全家桶；不引入 Redis、PostgreSQL、Waline、Kroki
   或在线状态组件；评论使用内置 SQLite 服务。
6. 私有内容、管理员能力和发布权限从架构开始隔离，而不是上线前补救。
7. 提供受限 MCP 接口，但默认关闭、默认只读，发布权限单独授予。

### 当前非目标

- 多用户协作、实时协同编辑、评论社区和复杂插件生态
- 通用 CMS、任意主题商店或后台执行 JavaScript/MDX
- 首版支持所有 Markdown 方言和所有 Mermaid 图类型
- 在没有真机测试前宣称“业内顶级”移动端体验
- 自动线上迁移或自动关停旧博客

---

## 2. 当前技术栈

版本以根目录 `package-lock.json` 为准，不因时间推移而自动升级。

| 层 | 当前实现 |
| --- | --- |
| 运行时 | Node.js 24（本地核实为 24.22.1） |
| 包管理 | npm 11、npm workspaces、精确依赖版本与 lockfile |
| 公开前台 | Next.js 16.5.0、React 19.3.1、React DOM 19.3.1 |
| 静态导出 | Next.js `output: 'export'`，正式与评审构建分离 |
| 管理后台 | Vite 8.4.1 + React；认证控制台、文章与草稿统一编辑器 |
| 编辑器 | `@northframe/editor` 为唯一编辑器内核（块感知无损 Markdown + 适配器驱动公开模板预览 + 锚点同步滚动，用于「文章」视图里的已发布文章与服务器草稿编辑）；独立维护于 `PolarisYu/Northframe-Editor`，主仓库通过 `packages/editor` git submodule 固定提交；旧 Vditor / Cherry Markdown / CodeMirror 包装与依赖已移除 |
| 文章版式壳 | `@northframe/article-view` 共享 5 套模板壳组件，供公开站与后台预览共同使用 |
| 服务端 | Fastify 5.12.8、`@fastify/static`、`@fastify/cookie`、`@fastify/multipart` |
| 媒体处理 | sharp 0.35.6：解码、自动旋转、尺寸限制、WebP 编码 |
| 动态数据 | Node.js 内置 `node:sqlite`；唯一原生依赖为 sharp |
| 内容校验 | YAML 2.9.1、Zod 4.6.7 |
| 登录安全 | Node.js `node:crypto` 实现 TOTP（RFC 6238）、恢复码哈希、WebAuthn（CBOR/COSE 验签，ES256/RS256/EdDSA）与 OIDC（PKCE、JWKS JWT 验证）；无额外认证依赖 |
| Markdown | react-markdown 10.1.0、remark-gfm、remark-math、本地 KaTeX HTML 插件、rehype-raw、rehype-sanitize、rehype-highlight 7.0.2、lowlight 3.3.0（公开端 192 种语言，后台预览 37 种常用语言）、按需 Mermaid 12.4.1 |
| 样式 | 原生 CSS、CSS 自定义属性、共享 design tokens；当前未使用 Tailwind |
| TypeScript | 5.9.3，严格模式及额外严格选项 |
| 服务打包 | esbuild 0.28.2，ESM 输出，含 CommonJS `createRequire` 兼容 banner |
| 测试 | Node.js test runner、Fastify inject、ReactDOM static markup、浏览器实测 |

### 编辑器相关当前状态

- 已发布文章与服务器草稿都在「文章」视图的统一编辑器中使用 `@northframe/editor`（块感知、源码偏移无损、即时块编辑与实时渲染、公开模板预览、双栏锚点同步滚动）；原独立 Editor Lab 实验页已移除，新建文章即创建服务器草稿
- 新编辑器架构、适配器指南与验收记录见 `packages/editor/README.md` 与 `docs/NORTHFRAME_EDITOR.md`；编辑器源码独立维护于 `https://github.com/PolarisYu/Northframe-Editor`（Gitea 镜像 `Polaris_Yu/Northframe-Editor`），主仓库通过 `packages/editor` git submodule 固定提交；修改编辑器时先在独立仓库提交并推送，再在主仓库更新 submodule 指针
- 公开站与后台预览共用 `@northframe/article-view` 模板壳；后台预览导入 `nf-prose-preview` / `article-preview.css` 并使用与公开站一致的 960px 视口断点
- 旧 Vditor、Cherry Markdown、CodeMirror 包装、序列化兼容层、自托管 Vditor 运行时资源、旧专属测试与 Editor Lab 工作台壳（`northframe-workbench.*`、`workbench.css`、`editor-workbench.css`、合成长文档）已移除
- 统一编辑器本地恢复位于 `apps/admin/src/editor/recovery.ts`，按 `post:<slug>` / `draft:<slug>` 记录（schema 2，忽略旧的 `northframe-editor-lab` 记录）；共享布局控制位于 `editor/editor-layout.ts`、`editor/layout-controls.*` 与预览 CSS；长文预览目录由 `editor/preview-toc.ts` / `preview-toc-core.ts` 按块缓存增量生成
- 长文编辑器性能优化（2027-01-02，编辑器 submodule `8687bbf`）：预览块按内容/渲染器 memo 并使用内容稳定 key，源码高亮按行 memo、镜像行测量只更新改动行；实测 735 块置顶长文即时编辑每键 `renderMarkdown` 0 次、双栏输入每次仅重渲染当前块，目录增量生成约 0.2ms/键
- 认证媒体上传已接入：sharp 转 WebP、长边 2560、内容寻址、`/media` immutable
  缓存；详见 `docs/MEDIA.md`
- 后台通用浮窗提示（Windows 8 风格右上角侧滑、关闭/自动回收/悬停暂停、可选操作按钮）已接入编辑器保存、图片上传及发布、媒体、评论、设置、备份、文章列表与账户/MCP 操作；公开构建不打包提示音，站点可通过 `window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds` 与 `ToastProvider` 自定义（含 `events.login` / `events.logout` 等命名事件音效，未配置时回退到 tone），示例见 `apps/admin/public/admin-config.example.js` 与 `docs/ADMIN.md`
- 公开演示后台可通过服务端 `NORTHFRAME_DEMO_MODE=true` 限制写入（仅允许 `demo-` 前缀草稿，禁发布/设置/媒体上传/备份/账户安全/评论审核/MCP 等，并支持 `NORTHFRAME_DEMO_OWNER_KEY` 本机脚本绕过）；体验账号与限制说明可通过 `window.__NORTHFRAME_ADMIN_CONFIG__.demo` 在登录页和后台横幅明确展示并预填登录表单
- `rehype-mermaid` / Playwright：构建期候选方案，未接入；当前公开端使用按需客户端 Mermaid SVG
- MCP TypeScript SDK：已接入（`@modelcontextprotocol/sdk@1.32.2`，默认关闭）
- Docker：本地当前直接运行 Node 进程；生产镜像尚未实现

### 代码块渲染与标注

- 公开站、私有文章和后台共享预览统一由 `packages/ui/src/markdown.tsx` 的
  `pre` 组件渲染：`code-block.tsx` 输出 `.nf-code-block` 外壳，`code-meta.ts`
  负责语言别名与文件名解析；顶部样式位于 `packages/ui/src/components.css`，
  颜色取自 `tokens.css` 的 `--code-*` token。语言 logo 使用
  `packages/ui/src/language-icons.ts` 内置的 38 个无边框 SVG（取自 OpenCode
  的 MIT 许可 file-type 图标集，署名与许可全文见 `THIRD_PARTY_NOTICES.md`），
  未知语言回退到单色代码图标；全部本地内联，不请求外部图标 CDN。
- 顶部栏左侧显示无边框语言 SVG logo 与语言名；如果围栏标注了文件名，则在
  logo 后显示文件名。支持以下等价写法：

  ````md
  ```ts title="src/app.ts"
  ```ts filename=deploy.sh
  ```ts src/app.ts
  ```ts:src/app.ts
  ```ts Dockerfile
  ````

- 顶部栏右侧为复制按钮：优先使用 `navigator.clipboard.writeText`，不可用时
  降级到临时 `textarea` + `execCommand('copy')`，并显示“已复制/复制失败”状态。
- 超过约 420px 的代码块在客户端挂载后折叠为 22rem 并显示“展开全部 · N 行”/
  “收起代码”；该交互是渐进增强。静态 HTML、无 JS 读者和私有静态页始终获得
  完整代码，复制按钮也只在客户端增强后显示，避免出现不可用的死控件。
- 展开/收起动画与正文 `:::details` 折叠块保持同一节奏：200ms
  `cubic-bezier(0.22, 0.75, 0.3, 1)` 的 `max-height` 过渡、160ms 渐变遮罩
  淡入淡出与 180° 箭头旋转；初始自动折叠不播放动画，
  `prefers-reduced-motion` 由共享全局规则关闭过渡。
- 代码块容器只承担横向代码滚动，不设置 `overscroll-behavior: contain`，因此
  鼠标位于折叠/展开/短代码块上时，纵向滚轮事件仍会传递给页面或后台预览面板，
  不会像旧目录滚动容器那样拦截页面滚动。
- 围栏元数据在净化前转为受白名单约束的 `dataLanguage`/`dataFilename`，不会
  进入代码文本或生成内联属性；Mermaid 围栏仍走既有图形渲染分支。
  `apps/web/test/code-block.test.tsx` 覆盖语言别名、文件名标注、净化、安全
  转义、无 JS 静态输出、折叠阈值及 38 个语言图标的安全/回退定义。

---

## 3. 仓库与运行时架构

```text
Northframe/
├─ apps/
│  ├─ web/                 Next.js 静态公开前台与版式实验室
│  ├─ admin/               Vite 管理后台、Northframe Editor 写作台与认证控制台
│  └─ service/             Fastify 静态托管、认证/写作/媒体/评论/发布/备份/审计 API
├─ packages/
│  ├─ article-view/        公开站与后台预览共享的 5 套文章模板壳组件
│  ├─ content/             YAML/Zod schema、Markdown 文件加载与路径限制
│  ├─ editor/              [git submodule → PolarisYu/Northframe-Editor] 块感知 Markdown 编辑器（即时渲染/源码/双栏/预览、适配器与锚点同步滚动）
│  └─ ui/                  共享颜色、字体、间距、动效、Markdown 管线与基础 CSS
├─ examples/content/
│  ├─ public/posts/        8 篇合成公开文章
│  ├─ private/posts/       私有泄漏检测金丝雀，不提供公开访问
│  └─ drafts/              草稿泄漏检测金丝雀
├─ scripts/                构建规范化、产物隔离检查及测试
├─ docs/                   本手册及专题文档
├─ content/                真实内容与运行时数据；Git 忽略
├─ storage/                本地数据库与运行状态；Git 忽略
└─ storage-production-preview/  静态评审数据库；Git 忽略
```

### 开发模式

```text
浏览器
├─ localhost:3000  Next.js dev（公开前台）
│  └─ /api/* rewrite → localhost:4100
├─ 127.0.0.1:5173 Vite admin（认证控制台，含文章/草稿统一编辑器）
└─ localhost:4100  Fastify（统计与健康检查）
```

根命令 `npm run dev` 同时启动这三个进程。`next.config.ts` 仅在开发模式配置
API rewrite；静态导出不支持 rewrite，正式静态页面由 Fastify 同源托管。

### 静态评审模式

Fastify 读取 `apps/web/out` 并托管静态文件，同时提供同源统计 API。当前人工
评审端口为 `4200`，版式实验室地址为 `http://localhost:4200/design/`。

本地 HTTP 静态验证使用 `NODE_ENV=test`，因为生产配置强制 HTTPS。此配置只允许
回环测试，不能作为公网部署方式。

### 服务端打包

`apps/service/build.mjs` 将服务打包到 `dist/index.js`：

- Fastify 与 Fastify 插件保持 external
- 内容 schema 和 YAML 打包进产物
- `createRequire` banner 用于 YAML 的 CommonJS `require('process')`
- 不生成 sourcemap

不要简单改回 `tsc` 直接运行：当前 TypeScript 源文件的扩展名解析与 npm workspace
TS 包在 Node ESM 下并不适合未经打包的直接生产运行。

---

## 4. 内容与数据模型

### 公开内容

公开构建只读取 `NORTHFRAME_PUBLIC_CONTENT_ROOT` 指向目录中的 `posts/`。
开发默认是 `examples/content/public`，不会递归读取其 sibling 的 private/draft
目录。

站点展示设置由 `NORTHFRAME_SITE_SETTINGS_PATH` 指向的 YAML 提供，默认是公开
内容根的 sibling `site.yaml`（真实内容 `content/site.yaml`，示例
`examples/content/site.yaml`）。共享 `@northframe/content/site` Zod schema
覆盖身份、导航、页脚、SEO、社交链接（含平台类型）、关于页资料、可选页面、浅/暗
强调色与动态背景；缺文件使用与现有站点一致的默认值，非法文件直接使构建失败。
缺少 `about` / `pages` / `dynamicBackground` 的旧配置文件也会补默认值。服务配置
拒绝把设置路径放进公开内容、草稿、私有内容或静态 release 根。发布子进程只收到
固定路径，不接收任意 shell 字符串。

可选页面配置位于 `site.yaml` 的 `pages.links`、`pages.projects`、`pages.now`、
`pages.library`、`pages.resources`、`pages.changelog`，默认全部关闭。每个页面包含
`enabled`、`title`、`intro` 和各自的分组/条目；后台 **设置 → 可选页面** 提供完整
编辑表单。启用后动态路由 `[page]` 在构建期生成对应静态页面，自动加入顶部导航
（不重复已有路径）与 Sitemap；关闭时不生成公开页面。关于页由 `about.avatar`、
`about.name`、`about.tagline` 和 Markdown `about.bio` 组成，社交链接来自
`social`，关于页按 `platform` 显示对应平台 logo（`auto` 时按域名/mailto/RSS 推断）。

控制台 **设置** 页通过 `GET/PUT /api/v1/admin/site-settings` 读写；PUT 需要
CSRF 与 SHA-256 `If-Match`，冲突返回 409，文件串行原子替换。保存只改源设置，
“保存并发布”跳到发布视图；设置随后烘入 HTML/RSS/OG。Analytics 的
`snippetId` 目前仅是受限预留字段，不输出脚本；私有文章运行页不在本期接入。

站点设置还提供可开关的 `dynamicBackground` 动态背景接口（缺省自动补齐，兼容
旧 `site.yaml`）：`enabled`、`preset`（当前内置 `pixel-macintosh`）、`palette`、
`defaultOn` 以及固定位置的趣味开关按钮 `toggle.variant`（`keycap`/`terminal`/
`minimal`）与 `toggle.label`。公开站仅在 `>=1024px` 宽屏桌面挂载懒加载引擎，
访客选择保存在 `localStorage`（`nf-dynamic-bg`）；背景场景底色始终读取页面
`--page` 并在浅/暗主题切换时自动换色，浅/暗主题均有内容区加权遮罩保证小字重
可读；默认仅在主页自动开启，进入文章等内页时以同款像素淡出（`pixelFadeOut()`）
关闭，返回主页恢复偏好，手动点击开关仍可重新打开；reduced-motion 下只渲染静态
帧。详见 `docs/DYNAMIC_BACKGROUND.md`。后台 **设置 → 动态背景** 提供同一接口的表单与
变更预览；移动端动态背景验证仍留待后续。

SEO 元数据由 `apps/web/lib/site-metadata.ts` 统一生成：所有静态页面都输出
canonical、Open Graph 和 Twitter Card；默认分享图是 `public/og-default.png`
（1200×630 PNG），当 `seo.image` 或文章 `cover` 是 SVG 时自动回退到下一张栅格图
或默认图。`seo.author` 默认 `Polaris`，可在后台设置页修改。`public/favicon.*`
提供默认浏览器与 Apple 图标，`identity.favicon` 非空时仍优先使用自定义设置。
`/search/` 标记为 `noindex, follow`，`unlisted` 文章保持 `noindex, follow`，
私有运行页继续返回 `X-Robots-Tag: noindex, nofollow, noarchive`。

结构化数据由 `apps/web/lib/structured-data.ts` 生成：布局输出 `WebSite` 与
`Person`，文章页输出 `BlogPosting` 与 `BreadcrumbList`；JSON-LD 中的 `<` 被转义为
`\u003c`，避免脚本注入，服务端静态 CSP 哈希逻辑也会覆盖内联 JSON-LD 脚本。默认
Metro Technical 与 Project Log 版式使用外层 `<article>` 语义标签。

每篇文章是 `<slug>.md`，Front Matter 主要包括：

- `title`、`slug`、`summary`
- `publishedAt`、可选 `updatedAt`
- `category`、`tags[]`
- 可选 `cover`
- `top`
- `visibility: public | unlisted`

`cover` 只接受 `/media/...` 或 `https://...`。它有两个用途：`photo-journal`
版式把它作为文章顶部整幅头图；主页与归档页的卡片把它作为缩略图。窄屏文章的
章节目录折叠块位于封面标题区之外（标题 `<header>` 的兄弟节点），展开目录不会
撑高封面背景或把封面裁成细长条。没有写
`cover` 时，卡片自动取正文第一张可用图片（Markdown 图片或迁移内容里的
`<img src>`），跳过代码块、站外链接和声明宽度小于 400px 的行内图标，因此旧
文章无需逐篇修改。预览图使用 960/1600 派生图，不会在首页解码原始大图。`最近更新` 大卡片遵循同一
规则：有可用图片时整幅显示该图片（左上角保留 `01` 标记），没有图片时保留原有的
Metro 网格与编号版式，不会出现空白框。

文件名必须与 slug 一致。slug 只允许小写字母、数字和连字符，最长 80。
旧 VanBlog 的下划线 slug 改为连字符；按所有者决定，服务层**不**自动做 301
映射（旧地址会 404）。
`unlisted` 文章可生成独立页面，但不进入公开摘要、搜索、RSS 或 Sitemap。

### 私有与草稿

版本化草稿读写已在 `dev` 实现：真实草稿位于 Git 忽略的 `content/drafts/`
（默认，可用 `NORTHFRAME_DRAFTS_ROOT` 覆盖），公开构建根之外；支持原子写入、
SHA-256 ETag/`If-Match`、409 冲突和 admin-only no-store API，详见
`docs/DRAFTS.md`。`examples/content/drafts` 仍是公开产物泄漏检测金丝雀，
不是真实草稿存储。草稿 front matter 允许不完整，严格 schema 校验属于发布管线。

密码保护私有文章已在 `dev` 实现：真实内容位于 Git 忽略的 `content/private/`，
读者经 `/private/<slug>/` 密码解锁获得 article-scoped grant（HttpOnly、窄 Path、
Secure、24 小时），密码轮换立即吊销；授权页共享公开渲染管线并 no-store/noindex。
详见 `docs/PRIVATE.md`。**私有媒体已实现 article-scoped 交付**：上传到独立私有
媒体根，只有持有该文章 grant 且文章正文确实引用该文件时才可读取（no-store），
公开路由与 `/media` 均不可访问；私有阅读页是独立轻量排版，与五套设计模板的
完全对齐属于后续工作。`examples/content/private` 仍是泄漏检测金丝雀。

### 文件加载安全限制

- Markdown 单文件最大 2 MiB
- Front Matter 最大 64 KiB
- 单个集合最多 1000 个 Markdown 文件
- 拒绝符号链接、路径逃逸、重复 slug、文件名/slug 不一致和重复 YAML key
- YAML 使用严格 core schema 与 alias 数量限制

### SQLite

当前数据库包括：

- `article_views`：文章 slug、非负累计 views、updated_at
- `admin_sessions`：Session/CSRF 哈希、用户名、认证方式（password/totp/recovery/passkey/oidc）、清洗后的 User-Agent、创建/活动/过期与撤销时间
- `admin_metadata`：管理员凭据版本、评论限流盐、空闲会话超时覆盖（`admin_idle_timeout_minutes`）等小型内部状态
- `admin_account`：控制台保存的管理员凭据 scrypt 哈希
- `admin_totp` / `admin_recovery_codes`：TOTP 密钥/待确认密钥/最后使用步长与一次性恢复码 SHA-256 哈希（0600 数据目录）
- `admin_passkeys`：WebAuthn 凭据 ID、COSE 公钥、算法、签名计数器、传输方式与标签
- `auth_challenges`：登录 MFA、WebAuthn 与 OIDC state 的一次性挑战哈希、负载、尝试次数与过期时间
- `article_grants`：私有文章 grant 的 SHA-256 哈希、密码版本摘要与过期时间
- `comments` / `comment_blocklist`：自建评论、回复关系、审核状态与屏蔽词
- `audit_log`：仅 actor/action/target/时间（最新 5000 条）
- `mcp_tokens` / `mcp_approvals`：MCP 令牌哈希、作用域、过期与人工审批

使用参数化语句、`BEGIN IMMEDIATE` 事务、WAL、外键和 busy timeout。
统计限流键中的 IP 只存在于有界内存表，不写 SQLite；进程重启后限流状态会重置。
统计页面包含阅读摘要、Top 8 文章阅读排行、站点内容构成卡片（文章状态环 + 前 5 标签
与其他标签占比环 + 分类/标签/媒体事实）、分类分布条形图、评论审核状态环图与完整文章
明细表。历史浏览量迁移、按日趋势图、更细粒度的报表与防刷策略增强尚未完成。
后台「版本信息」页（`#/about`）展示 Northframe 与独立 Northframe Editor 的版本与
特性、工作区包版本、直接使用的开源项目（版本/许可/角色）、设计参考项目与归属声明，
并读取 `/api/v1/health` 与当前概览显示服务端版本和线上 release；所有 logo 为本地
内联 SVG，不触发外部图片或脚本请求。

---

## 5. 当前已实现功能

### 公开页面

- 首页、归档、文章、搜索、关于、工具页
- 响应式 Metro 导航；窄屏导航可横向滚动，不再直接消失
- 本地 Unix 时间戳转换工具
- 统一尾斜杠文章 URL：`/post/<slug>/`
- RSS、robots.txt、sitemap.xml 与 canonical URL 使用同一路径辅助函数
- 全站 Open Graph/Twitter 卡片、默认 1200×630 分享图、favicon、JSON-LD 结构化数据与 `/search/` noindex
- 阅读计数通过客户端 effect 请求，统计失败不阻止正文阅读
- 主题使用 300ms 根视图交叉淡化（View Transition），折叠区使用原生
  `details` 高度/箭头过渡，照片保持原生 `loading="lazy"` 并在加载后错峰淡入；
  无 JavaScript 时内容仍直接可见，reduced-motion 下取消动画
- 顶栏向下滚动后收起、向上滚动 24px 后恢复；实测顶栏高度写入
  `--header-height`，hash 跳转与焦点滚动通过 `scroll-padding-top` 留出空间。
  只有键盘焦点（`:focus-visible`）会强制显示顶栏；触摸/指针点击导航后残留的
  焦点不会阻止顶栏在继续下拉时收起
- 右下角回到顶部按钮在滚动 480px 后出现；隐藏时移出 tab 顺序，回顶后焦点移到
  `#main-content`
- 可选动态背景（`dynamicBackground`，默认内置 Pixel Macintosh 像素图标墙）：
  宽屏桌面右下角固定趣味按键开关，访客偏好本地记忆；场景底色与页面 `--page`
  一致并随浅/暗主题自动切换，移动端与 reduced-motion 有明确降级，详见
  `docs/DYNAMIC_BACKGROUND.md`
- 关于页资料区与社交平台链接：头像、显示名称、标语、Markdown 简介，平台 logo
  图标支持常见社交平台与自动识别
- 可选常见页面（默认关闭）：友链、项目 / 作品集、近况、书影音、资源导航、更新日志；
  启用后自动加入导航与 Sitemap，详见 `docs/ROADMAP.md` Phase 4.8

### 版式实验室

| 路由 | 内容 |
| --- | --- |
| `/design/` | 模板总览 |
| `/design/metro-technical/` | 技术长文、目录、代码、表格、提示块 |
| `/design/editorial-serif/` | Serif 长文、引用、图注 |
| `/design/swiss-research/` | 研究编号、表格、公式/图形输出区域 |
| `/design/photo-journal/` | 9 张合成插画占位 SVG + 12 张合成风景占位 SVG、分组混合比例画廊 |
| `/design/project-log/` | 里程碑、状态、问题、方案对比 |

这些是当前可交互的**版式原型**，不是最终字体与渲染规范。研究页的公式和
图形区域仍是设计占位；真实文章管线已支持 KaTeX HTML 与 Mermaid SVG。

画廊使用原生 `<dialog>`，已实测打开、下一张、Escape 关闭与滚动恢复。
已在 Android 真机（MI 6、MIX 2 的 Via / 系统 WebView）验证；尚未进行真实
iOS 设备验证。

### 服务与安全基础

- Host 允许列表和非法 Host 拒绝
- 路由级 mutation Origin / Sec-Fetch-Site 检查：管理 API 仅接受 adminOrigin + `same-origin`，公共写接口仅接受 publicOrigin
- 有界 LRU 内存限流与 pinned 全局桶（管理员登录、每篇私有文章解锁）；避免攻击者 key 填满表导致全局 fail-closed 或重置全局计数
- 评论读取限流、待审/总量上限；私有媒体按渲染后的实际资源 URL 授权，公共媒体引用扫描包含私有文章并规范化 URL
- 备份 restore 事务化（失败回滚、tar 头/路径/大小校验、流式哈希校验、pending DB 0600、重启前拒绝写入）；发布 build/rollback 共用单飞互斥并限流
- 参数化 SQLite 写入
- `nosniff`、frame deny、Referrer-Policy、Permissions-Policy 等响应头
- 静态 HTML 按内联脚本计算 CSP SHA-256，不依赖全局 `unsafe-inline` 脚本
- 生产环境要求 HTTPS public origin 并启用 HSTS
- `trustProxy` 仅接受 `false` 或明确的代理 IP 列表，拒绝 `true`
- 原始 HTML 白名单消毒，过滤脚本、事件属性、危险 URL、iframe/object
- 静态 media/private-media/admin 输出根与仓库、状态、内容目录及彼此的包含/重叠 fail-closed；OIDC 邮箱允许列表要求布尔 `email_verified: true`；WebAuthn 注册与断言强制 UV；TOTP 关闭与恢复码重生成共用账号当前密码限流；管理主机隔离与 `no-store`/`X-Robots-Tag` 在 `onRequest` 生效
- 管理员 scrypt 哈希、独立 Session、CSRF、登录限流、空闲/绝对过期；可选 TOTP 二次验证 + 一次性恢复码、WebAuthn 通行密钥（密码免输与第二因素）、默认关闭的通用 OIDC SSO（强制邮箱/组允许列表）、账号页可调空闲超时与活动会话查看/吊销；详见 `docs/AUTHENTICATION.md`
- 修改管理员用户名或密码哈希后，启动时撤销旧 Session；环境凭据变化或关闭认证时同时清除已登记 MFA/通行密钥并撤销旧 Session 以便恢复
- 管理端登录页支持 `GET /api/v1/auth/config` 动态展示通行密钥与 SSO 入口；密码登录在启用 TOTP 后返回 5 分钟一次性 MFA 挑战，MFA 校验带每挑战 5 次上限与独立限流；浏览器端按空闲超时本地计时自动登出
- `NORTHFRAME_ADMIN_ORIGIN` 与公开站使用不同 hostname，认证 API 在 Public hostname 返回 404
- 管理端通过焦点/可见性事件及无 Token 的 BroadcastChannel 同步多标签页会话

管理员认证细节见 `docs/AUTHENTICATION.md`。当前认证开放文章读写与修订、媒体上传与
独立媒体库、版本化草稿、草稿转公开/私密、发布与回滚、评论审核、备份/审计以及
MCP（已合入公开基线，默认关闭，`NORTHFRAME_MCP_ENABLED=false`）。

- 版本化草稿读写：`content/drafts/`、原子写入、SHA-256 ETag/`If-Match`、
  409 冲突（含 `currentDigest`）、per-slug 串行化 check-then-write、
  admin-only no-store API 与写入限流；详见 `docs/DRAFTS.md`
- 媒体列表与引用安全删除：扫描公开文章与草稿引用，被引用返回 409 与引用
  位置，未引用才删除并清理空目录；引用检查见 `docs/MEDIA.md`
- 独立媒体库页面：公开/私有双存储、960 派生图分批网格、多文件拖拽上传、
  URL/Markdown/HTML 复制、alt/说明 sidecar（`storage/media-library.json`）、
  引用位置与孤儿扫描；批量清理在服务端再次校验引用，见 `docs/MEDIA.md`
- 自建评论与留言板：SQLite `comments`/`comment_blocklist`，公开提交待审核优先，
  支持回复、屏蔽词、蜜罐、最短提交时间与 IP HMAC 限流（不保存 IP）；后台
  审核队列支持通过/拒绝/批量删除，文章页与 `/guestbook/` 共用公开 API，见
  `docs/ADMIN.md`
- 运维：流式 tar.gz 备份（content、媒体、SQLite `VACUUM INTO` 快照 + SHA-256
  清单）、校验后恢复与待恢复数据库重启切换；生产默认每 24 小时自动备份并保留
  最新 7 份（`NORTHFRAME_BACKUP_SCHEDULE_HOURS` / `NORTHFRAME_BACKUP_RETENTION`，
  开发/测试默认关闭），异地副本与维护窗口见 `docs/DEPLOYMENT.md`；最多四个
  历史发布版本及按 ID 回滚；仅记录 actor/action/target/时间的审计日志，见
  `docs/ADMIN.md`
- 发布管线：草稿经完整公开 schema 校验后 promote 到公开内容根；固定参数、
  串行、限时的 Next.js 构建，canary/版式排除扫描，原子 promote 与回滚；
  详见 `docs/PUBLISH.md`
- 私有文章授权：scrypt 文章密码、article-scoped grant（窄 Path/HttpOnly/Secure）、
  密码轮换吊销、解锁限流、共享渲染管线 no-store 输出；公开转私密移除公开源文件
- 私有媒体：独立私有媒体根、`/private/<slug>/media/...` 按 grant + 正文引用
  双重校验交付（no-store），公开路由不可达；媒体视图可切换公开/私有存储上传
- 按文章版式模板：front matter `template` 选择 5 套排版（默认 metro-technical），
  经发布 schema、Web 渲染与统一编辑器版式选择器贯通；详见 `docs/TEMPLATES.md`
- 标题锚点与目录共用 CommonMark/GFM AST 和全文唯一 ID 分配；Photo Journal
  支持平铺/拍立得堆叠、逐字图注、灯箱、实例隔离的键盘操作与焦点恢复。
  大画廊模式切换使用最多四张克隆卡片的直接几何 FLIP，分别过渡外框、图片边框
  和图注布局，保留旋转而不非等比缩放照片；真实卡片只显示在克隆下方，不在交接时
  再次淡入，整个克隆容器作为一层统一淡出，避免顶层照片透明时透出其他克隆。
  未参与 FLIP 的卡片在切换期间冻结 transition 并立即隐藏，滚动或视口变化会立即
  清理克隆并显示最终布局。照片配文统一左对齐、非斜体和 0.04em 字距，使克隆与
  真实卡片文字完全一致，不再把独立斜体段落当作 Photo Journal 图注。
  画廊使用 960/1600 长边 WebP 派生图并统一两种模式的 `sizes`，灯箱仍读原图；
  位移使用合成 `translate`，已知宽高比在重新挂载时保留，避免 4:3 占位回流。
  20 次快速切换实测 0 个 long task、图片解码合计 9.7ms，未出现堆内存持续增长。
  照片堆高度改为按全部照片（读取 WebP 头字节得到比例，不解码像素）一次算出的
  最大值并固定，翻页时不再随当前可见照片变矮；退出照片堆的卡片在滑回底部时
  以 380ms 淡出，而不是瞬间消失
- 结构化写作：白名单 `:::tip/note/info/warning/danger/success/details/gallery`
  由共享消毒管线渲染，后台预览提供结构化预览；详见 `docs/DIRECTIVES.md`
- 详见 `docs/PRIVATE.md`

### 当前明确未完成

1. 真机 iOS/Android 中文 IME、移动键盘与持续输入体验的最终验收
2. 私有阅读页与五套公开版式及站点设置的完全对齐
3. 嵌套指令、GitHub alert 语法、EXIF 元数据提取与公式/Mermaid 全量视觉回归快照
4. 草稿修订历史/diff/恢复（发布文章的修订与恢复已实现；草稿删除已在文章视图实现）
5. 异地备份位置/自动化（当前默认保留最新 7 份；异地副本需所有者决策）
6. 多用户/访客作者协作（Phase 4.7 规划，不属于当前 beta）

后台 Vite 应用当前提供管理员登录、注销、文章与草稿列表（已发布 / 草稿 / 全部标签，全部视图混排并带草稿徽标）、新建文章（创建服务器草稿）、统一文章编辑器、独立媒体库、权限状态页、认证媒体上传和版本化草稿读写。
统一编辑器与已发布文章编辑页使用 `@northframe/editor`：块感知无损 Markdown、
即时块编辑与实时渲染（Enter 拆分、空新段落 Backspace 回到紧邻前一块）、公开模板预览
（`@northframe/article-view`）、桌面源码+预览双栏与内容相对锚点顶部的双向对齐同步滚动；"文章"视图拥有两种编辑路由（`#/posts/<slug>` 已发布文章、`#/drafts/<slug>` 草稿，旧 `#/editor` 重定向），草稿保存使用 If-Match 并在转为公开/私密时才做完整公开字段校验。IndexedDB 本地恢复按 `post:<slug>` / `draft:<slug>` 记录未保存修改；草稿 API 契约与冲突模型
见 `docs/DRAFTS.md`。`editor-layout.ts` 根据 UA、指针类型、窗口尺寸与长宽比选择单栏或
桌面双栏，可在界面切换自动/单栏/双栏。管理页通过 `img-src 'self' data: blob:` CSP
阻止编辑器加载任意远程图片。图片上传经 sharp 转为 WebP 并按内容哈希存储，静态服务使用
一年 immutable 缓存；详细状态与验收门槛见 `docs/NORTHFRAME_EDITOR.md`、`docs/IR_EDITOR.md`
与 `docs/MEDIA.md`。

---

## 6. 版式预览与正式构建隔离

预览文件命名为：

- `page.preview.tsx`
- `layout.preview.tsx`

`next.config.ts` 仅在开发模式或 `NORTHFRAME_INCLUDE_DESIGN_PREVIEWS=true` 时，
将 `preview.tsx` 加入 `pageExtensions`。

正式构建不使用这些页面，并通过自动检查确认：

- 没有 `out/design` 路由目录
- 首页没有 `/design` 导航链接
- 没有 `photo-01` 至 `photo-04` 的专用素材

摄影 SVG 位于 `apps/web/assets/design`，通过 import 引用并带内容哈希；不再
从 `public/` 无条件复制。

**PowerShell 陷阱：** 操作动态目录 `[template]` 时必须使用 `-LiteralPath`，
否则方括号会被解释为通配符。

---

## 7. Next.js 16 Windows RSC 临时方案

上游问题：静态导出时 Windows 路径分隔符会生成嵌套 RSC 文件，而浏览器请求
平面文件名。

- Issue：https://github.com/vercel/next.js/issues/85374
- 未合并修复 PR：https://github.com/vercel/next.js/pull/99058

`apps/web` 的 build 在 `next build` 后执行：

```sh
node ../../scripts/normalize-static-export.mjs out
```

脚本将 `__next.archive/__PAGE__.txt` 规范化为
`__next.archive.__PAGE__.txt`，并有独立 fixture 测试。官方修复发布并验证之前，
不要删除该步骤。

另一项约束：`output: 'export'` 不允许动态路由的 `generateStaticParams()` 返回
空数组，所以预览不能使用“返回空列表”的方式关闭。

---

## 8. 常用命令

### 安装与启动

```sh
git submodule update --init --recursive
npm ci
npm run dev
```

依赖 lockfile 已提交，接手时优先 `npm ci` 而不是重新解析版本。首次克隆或切换分支后先初始化 `packages/editor` submodule（编辑器独立仓库随后在根目录运行 `npm ci` 与测试，见 `packages/editor/README.md`）。

npm 可能提示 esbuild 安装脚本未在 allowScripts 清单。当前已核实其平台预编译
二进制可正常工作，**不要为了消除警告而全局放行所有安装脚本**。如未来确实
需要脚本，先审查包与脚本内容，再单独决定。

### 类型、测试与构建

```sh
npm run typecheck
npm test
npm run test:artifacts
npm run test:production-build
```

当前基线（2027-01-02，`dev`）：

- 357 个测试通过（root 3、admin 60、service 150、web 100、content 17、editor 27）
- 类型检查通过
- `npm run test:production-build` 通过（634 个公共产物文件，无泄漏/sourcemap）
- 公开产物金丝雀和 sourcemap 检查通过
- `npm audit --omit=dev` 为 7 条记录（3 low、4 moderate，无 high/critical）：既有
  3 条 low 来自嵌套 `remark-math → micromark-extension-math → katex`
  （`GHSA-238p-pmpm-9mq7`），4 条 moderate 来自
  `@fastify/static → glob → minimatch`（当前静态挂载均 `wildcard: true`，不经过
  glob 显式枚举路径；可用修复需破坏性降级 `@fastify/static`，记录为后续依赖跟进）

这些数字是日期快照。后续必须根据真实命令输出更新，不能直接复制为永久事实。

### 静态资源压缩与缓存

`apps/web` 的构建在 Next.js 导出后运行 `scripts/precompress-static.mjs`，为
HTML/JS/CSS/JSON/XML/SVG 等文本资源生成 `.br` 和 `.gz` 副本。服务端静态插件
开启 `preCompressed: true`，按 `Accept-Encoding` 直接返回预压缩文件，不在请求时
临时压缩。

缓存策略：

- `/_next/static/**`：`public, max-age=31536000, immutable`
- HTML：`public, max-age=0, must-revalidate`
- 其他静态文件：`public, max-age=3600`
- `/media/**`：`public, max-age=31536000, immutable`

### 恢复带版式实验室的评审构建

`test:production-build` 会覆盖 `apps/web/out` 并排除预览。若需要继续在 4200
查看模板，PowerShell 中执行：

```powershell
$env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
$env:NORTHFRAME_SITE_URL='http://localhost:4200'
npm run build --workspace @northframe/web
npm run test:artifacts
```

进行正式构建前清除显式评审变量：

```powershell
Remove-Item Env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS -ErrorAction SilentlyContinue
```

### 启动本地静态评审服务

```powershell
$env:NODE_ENV='test'
$env:NORTHFRAME_SERVICE_PORT='4200'
$env:NORTHFRAME_PUBLIC_ORIGIN='http://localhost:4200'
$env:NORTHFRAME_STORAGE_ROOT='../../storage-production-preview'
$env:NORTHFRAME_SITE_URL='http://localhost:4200'
npm run start --workspace @northframe/service
```

仅用于回环测试。生产不得使用 HTTP 或 `NODE_ENV=test` 规避安全要求。

---

## 9. 测试与安全验收要求

### 当前自动测试

- 内容加载、排序、unlisted 过滤、私有 fixture 不进入公开摘要
- 公开目录中的密码文章拒绝
- 文件名/slug、重复 YAML key 校验
- trust proxy、HTTPS、存储目录与 origin 配置校验
- 健康接口安全头
- 管理员登录、错误密码、限流容量、Session 过期、凭据轮换与关闭认证吊销
- TOTP RFC 6238 向量/漂移/重放、MFA 挑战/尝试上限/恢复码一次性、账号页空闲过期设置与活动会话吊销
- WebAuthn 软件认证器注册/密码免输登录/错误挑战/重放/计数器回退/通行密钥第二因素/删除
- OIDC 授权码 + PKCE 端到端（Mock Provider 发现、JWKS/RS256 校验、state Cookie 绑定、允许列表拒绝、回调取消）与安全配置校验
- Public hostname 与百分号编码路径 404、CSRF 注销拒绝及无副作用、生产 Secure Cookie
- 被限流 IP 不再创建账号限流键；限流表满时 LRU 驱逐攻击者 key 而非全局 fail closed；pinned 全局桶（分布式登录/解锁）不可被驱逐
- 路由级 Origin/Fetch-Metadata 隔离（公共 Origin 打管理 API 403、same-site 拒绝）
- 备份恶意归档（坏 tar 校验和/路径穿越）拒绝、恢复失败回滚、重启前写入 503、敏感文件 0600
- 评论读取限流、待审队列上限、严格评论 ID 与屏蔽词响应状态一致
- 私有媒体纯文本提及不授权、实际资源 URL 授权；公共媒体扫描私有文章与编码 URL
- 发布 rollback/build 并发互斥与 rollback 限流；AVIF/heif 策略、严格 YAML、CSP 实体绕过与保留路径校验
- 真实浏览器登录/注销，以及双标签页会话同步
- 关于页资料区、社交平台 logo/自动识别、可选页面导航与内容校验、省略字段兼容默认值
- 后台版本信息页数据（工作区包版本与 package.json 对照、开源依赖与参考项目清单）、
  `#/about` hash 路由、CSP 元数据与路由回退
- 缺失/跨 Origin 的统计请求拒绝
- 浏览计数去重、私有 slug 和路径字符串拒绝
- 恶意 HTML、事件属性、javascript URL、iframe/object 清理
- 安全图片、外链和相对路径保留
- Windows RSC 规范化 fixture

### UI 修改还需执行

- 浏览器 console 无错误
- 直接访问与客户端 Link 导航都正常
- 首页、归档、正文与相关模板无页面级横向溢出
- 窄屏导航仍可到达所有主页面
- 暗色模式、键盘和 reduced-motion 不被破坏
- 画廊改动需重测打开、切换、关闭、滚动恢复

设备模拟不替代真机；发布验收仍要求 iOS Safari 与 Android Chrome 中文 IME
长文编辑测试。

### 后续功能的安全门槛

私有文章必须增加 title/slug/body/media canary 的全产物扫描、授权隔离、
no-store、密码轮换吊销、公开转私有的旧文件清理。后台写入必须先完成认证、
CSRF、原子写入、路径与上传检查，再开放 UI。构建必须串行、固定参数、限制资源，
失败保留上一份可用产物。

---

## 10. 路线图与推荐工作顺序

详细版本见 `docs/ROADMAP.md`，实际接手顺序如下：

### 下一阶段 A：编辑器与后台基础

管理员密码哈希、独立 Session、过期、CSRF、限流与凭据轮换吊销已经完成，
并通过接口及真实本地浏览器登录/注销验证。2026-12-24 起进一步实现 TOTP +
恢复码、WebAuthn 通行密钥、通用 OIDC SSO、账号页空闲过期设置与活动会话管理
（本地 Chrome CDP 虚拟认证器验证通过；详细边界见 `docs/AUTHENTICATION.md`）。

1. 已发布文章与服务器草稿编辑均已统一到 `@northframe/editor`，旧 Vditor 包装与依赖已移除；完成旧文章 Markdown 往返保真验收与真机中文输入体验确认。
2. 实测真机中文 IME、持续输入性能、移动端键盘/安全区、原文保真和资源自托管。
3. ~~在现有认证边界内开放草稿读写，加入 ETag/base revision，禁止 last-write-wins~~
   **已完成**：版本化草稿 API、原子写入与冲突模型见 `docs/DRAFTS.md`，文章视图已接入。
4. IndexedDB 本地恢复已搬入统一文章编辑器（按 `post:<slug>` / `draft:<slug>`，保存内容/base digest）；真机测试仍待完成。

### 下一阶段 B：发布与私有内容

1. ~~原子内容写入和安全媒体上传~~ 已完成。
2. ~~公开内容 staging、空目录构建、canary 扫描、原子 promote~~ 已完成，
   见 `docs/PUBLISH.md`（固定参数串行构建、输出限制、失败保留当前版本）。
3. ~~失败回滚~~ 已实现目录交换回滚。公开转私有的陈旧产物清理随私有内容实现。
4. 私有文章独立非公开产物与 article-scoped grant（Phase 3 前置）。

### 下一阶段 C：兼容渲染与迁移

1. 统一 AST 的标题 ID/TOC、旧指令白名单。
2. 严格 KaTeX/MathJax 选择与公式 fixtures。
3. 用真实 Chromium 的 `rehype-mermaid` 候选方案，错误必须阻止发布。
4. 内容哈希的构建期图片管线。
5. 从只读 VanBlog 快照迁移，先做 dry-run 清单，不直接写生产数据库。

### 下一阶段 D：MCP

先做公开只读工具，再做独立 author scope，最后才考虑单独 publish scope。
MCP 非浏览器请求需要独立 Bearer 与协议头验证，**不得为了兼容 MCP 而全局
关闭现有 Origin/Fetch Metadata 防护**。

---

## 11. VanBlog 迁移已知事实

本地 VanBlog 备份目录当前有：

- 20 个可读取的 Markdown 文件，对应 20 篇正式文章
- 一个文件名以 `.json` 结尾、实际带 `VANBLOG-BACKUP-AES256-GCM-V1` 文件头的加密备份

服务器只读检查曾确认：

- 20 篇正式文章、8 篇草稿、4 个分类、32 个标签、1 个自定义页面
- 静态目录约 292 个文件、329.2 MiB，不全是图片
- 二开附加的 documents/mindmaps/moments/nav tools/pipelines 数据均为 0
- 旧 Mongo 目录未挂载；当前主要数据在 PostgreSQL

文章语法盘点：6 篇 Mermaid、11 篇原始 HTML、10 篇自定义提示块、18 篇包含
`<!-- more -->`、2 篇含数学语法。迁移器必须保留这些语义，并处理 `/static/img/...`
媒体路径。

不要求先破解加密备份；可从只读 PostgreSQL 快照构建迁移器。用户密码、访问
令牌、JWT、云盘凭证、数据库密钥与访问日志不进入新内容仓库。历史浏览统计优先
只迁移累计值。生产 SSH/Token 凭据不记录在本仓库。

---

## 12. MCP 当前约定

专题文档：`docs/MCP.md`。

已实现公开只读工具：`search_posts`、`list_posts`、`get_post`、`list_taxonomy`、
`get_site_info`。文章正文必须分块，列表必须分页，不能把长文和数据库整个塞给模型。

作者和发布权限分开：

- `drafts:read` / `drafts:write` 处理草稿
- `publish:run` / `release:rollback` 单独授予且默认关闭，并需控制台人工审批
- MCP token 不复用后台密码、后台 Session 或文章密码
- 只保存 token hash，支持过期和吊销
- 文章中的指令文本永远只是数据，不能触发工具副作用

MCP 已实现到 M1–M3（并包含 M4 的公开媒体元数据只读工具），M0–M3 自
`v0.1.0-beta.2` 起进入公开基线，随 `v0.1.0-beta.4` 发布并由 `v0.1.0` 正式版继续提供：
官方 `@modelcontextprotocol/sdk@1.32.2` 的无状态 Streamable HTTP `POST /mcp`
（仅 MCP/admin host、独立 Bearer、`public:read` 公开内容、`drafts:read/write`
草稿服务、`publish:run`/`release:rollback` 人工审批队列、`media:read` 公开媒体
元数据）、HMAC-SHA-256 令牌、`mcp_tokens`/`mcp_approvals` 表、管理 API 与
Account → MCP UI。默认 `NORTHFRAME_MCP_ENABLED=false`；评论审核/统计工具仍为可选
后续项。

---

## 13. 代码约定与常见陷阱

1. TypeScript 使用单引号、无分号风格，保持现有结构。
2. 样式使用共享 token 与直角组件，不在新组件中随意引入圆角、弥散阴影或渐变。
3. 客户端组件只接收精简可序列化数据，不把整篇 Markdown 或 Node-only 模块传进去。
4. `apps/web/lib/routes.ts` 是纯路径工具，可被客户端引用；`lib/content.ts` 含
   Node 文件系统逻辑，不能为复用路径函数而打进客户端。
5. React effect 必须允许开发 Strict Mode 的 setup/cleanup/re-setup，不要用一次性
   ref 让请求永远无法重新挂载。浏览计数已修复过这个问题。
6. Next.js API 以当前安装版本文档为准，不凭旧版本经验修改。保留
   `apps/web/AGENTS.md`，不要删除自动生成说明。
7. `.next` 是缓存，可能被 dev 进程锁定；清理前只停止自己启动的进程，不要强杀
   不明确的 Node 进程。
8. 生产服务必须 HTTPS；本地静态测试使用 test 环境和回环，不增加全局 insecure 开关。
9. 真实内容、`.env`、SQLite、媒体、访问令牌、SSH 私钥不得提交。
10. 修改公开/私有构建行为后，必须重建产物并重新扫描，旧 `out` 不能作为证据。

---

## 14. Git 与文档维护

- 公开仓库：`https://github.com/PolarisYu/Northframe`
- 默认分支：`main`
- 私有远程、部署地址、凭据与本地网络配置不写入仓库
- 初始基础提交：`8db5cc9`
- 中英文 README 提交：`1b6542c`

提交信息使用清晰的 conventional commit 风格。未完成阶段可以小步提交，不把
“设计文档”写成“功能实现”。

修改功能时同步维护：

1. `README.md` 与 `README_EN.md` 的状态和命令摘要
2. 本文的技术栈、功能矩阵与接手说明
3. `docs/ROADMAP.md` 的阶段状态
4. 涉及安全边界时的 `SECURITY.md`
5. 上游问题变化时的 `docs/KNOWN_ISSUES.md`

测试数量、页面数量、依赖版本和完成状态只能根据真实结果更新。

---

## 15. 新会话/新模型接手清单

1. 阅读根 `AGENTS.md`、本文、`README.md`、`SECURITY.md`、`docs/ROADMAP.md`。
2. `git status --short --branch` 与 `git log -5 --oneline`，确认是否有用户未提交工作；
   不要覆盖或删除不熟悉的改动。
3. 检查 Node.js 24；依赖缺失时用 `npm ci`。
4. 运行 `npm run typecheck` 和 `npm test` 建立基线。
5. 需要构建时运行 `npm run test:production-build`；需要模板预览时恢复 review build。
6. 不假设旧会话中的 3000/4100/5173/4200 进程仍在运行，也不要结束不属于自己的进程。
7. 不接触旧 VanBlog 数据或服务，除非项目所有者另行明确授权具体操作。
8. 先完成当前阶段的最小可验证切片，不同时重写编辑器、MCP、迁移和渲染器。
9. 修改后执行相应测试和浏览器验证，更新文档，再提交和推送。
10. 向项目所有者报告时，明确“已验证”“仅实现”“仅设计”“尚未验证”四类状态。
