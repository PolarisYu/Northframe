<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/northframe-logo-dark.svg">
    <img src="docs/assets/brand/northframe-logo-light.svg" alt="Northframe" width="360">
  </picture>
</h1>

<p align="center"><strong>A sharp, content-first publishing system.</strong></p>

<p align="center">
  <a href="https://blog.polaristation.fun"><img alt="Blog" src="https://img.shields.io/badge/blog-blog.polaristation.fun-1683c5"></a>
  <img alt="Version" src="https://img.shields.io/badge/version-v0.1.3-151515">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-2ea44f">
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D24-339933">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16.5-151515">
</p>

<p align="center">
  <a href="README_EN.md">English</a> · <strong>简体中文</strong> ·
  <a href="https://github.com/PolarisYu/Northframe">GitHub</a> ·
  <a href="docs/RELEASE_NOTES.md">正式版发布说明</a> ·
  <a href="docs/ADMIN.md">后台设计</a>
</p>

<p align="center">
  <img src="docs/assets/readme/hero-mockup.webp" alt="Northframe 界面预览：ThinkPad 风格桌面端显示示例站点公开首页，索尼 XZP 风格手机显示移动端首页" width="100%">
</p>

Northframe 是 Polari_S_tation 背后的新一代博客发布系统：**Next.js 静态公开前台 +
Northframe Editor 写作台 + 自建 SQLite 后台服务**。视觉语言结合 NextMe 的留白和文字层级，
以及 Metro 的直角、网格、细线与克制动效。

> 说明：下文截图均由仓库内置的合成示例内容渲染，用于展示界面与版式，不包含真实文章或站点数据。

> **正式版状态：`v0.1.3`。** 当前生产入口由 Northframe 提供服务（公开站
> `blog.polaristation.fun`，管理后台 `blog-admin.polaristation.fun`），包含统一的
> Northframe Editor 文章/草稿工作台、可选 TOTP / 恢复码 / Passkey / OIDC 登录安全、
> 统计仪表板、版本信息页、可选公开页面、定时备份与恢复演练，以及默认关闭的 MCP
> 接口；`v0.1.3` 补丁优化了长文章编辑器性能（预览按块记忆化、目录增量缓存、
> 逐行高亮与行号增量测量），`v0.1.2` 补丁修复了编辑器双栏同步滚动预览顶部错位和
> 即时渲染空新段落 Backspace 焦点跳到文末的问题，`v0.1.1` 补丁修复了移动端顶栏
> 触摸导航后的自动收起问题。原有 VanBlog 实例与数据保留为观察期回滚目标。

## 为什么是 Northframe

- **Markdown 是唯一事实源**：文章、草稿和站点设置都是普通文件，可迁移、可审查。
- **公开阅读完全静态**：文章页面不查询数据库，评论和阅读统计是独立的同源 API。
- **写作体验面向长文与技术博客**：Northframe Editor 块感知无损 Markdown、即时块编辑与实时渲染、双栏源码+公开版式预览与内容相对锚点顶部对齐同步滚动、本地 IndexedDB 恢复。
- **后台覆盖完整生命周期**：文章、媒体、评论、设置、发布、备份、审计都在控制台完成。
- **默认安全边界**：公开/私有/草稿目录隔离，Host/路由级 Origin/Fetch-Metadata/CSRF/CSP/限流/权限分离。
- **单机可运行**：Node.js 24 + 内置 `node:sqlite`，不需要 Redis、PostgreSQL 或外部服务。

## 亮点一览

### 1. 内容优先的公开前台

公开前台由 Next.js 16 静态导出。首页、归档、搜索、文章、关于、工具和留言板共享
Metro 设计系统；卡片自动读取 `cover` 或正文第一张可用图片，并优先使用 960px
WebP 派生图，避免在列表页解码大图。

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/home.jpg" alt="示例站点首页"></td>
    <td width="50%"><img src="docs/assets/readme/archive.jpg" alt="示例站点文章归档"></td>
  </tr>
  <tr>
    <td align="center"><sub>示例站点首页与置顶推荐卡片</sub></td>
    <td align="center"><sub>按时间排列的归档卡片与条目统计</sub></td>
  </tr>
</table>

- 五套文章版式：**Metro Technical、Editorial Serif、Swiss Research、Photo Journal、Project Log**
- Photo Journal 摄影画廊：方向键/Escape、平铺与拍立得堆叠、直接几何 FLIP 交接
- 白名单 `:::tip / note / info / warning / danger / success / details / gallery` 指令
- KaTeX MathML 公式与按需加载的 Mermaid SVG
- 代码块高亮与 OpenCode 风格顶部栏：无边框 SVG 语言 logo、语言名或可选文件名（```` ```ts title="src/app.ts" ````）、一键复制、超长自动折叠（沿用正文折叠块的 200ms 展开动画，代码块内纵向滚轮继续滚动页面）
- 目录锚点、搜索、RSS、Sitemap、主题切换
- 可选动态背景（`dynamicBackground`）：内置 Pixel Macintosh 像素图标墙与四组模拟窗口动画，宽屏桌面右下角固定 44×44 像素小电脑开关（开机屏幕显示 `^_^`、关机黑屏 CRT 熄灭动画；键帽/终端/极简样式与文案可配置），场景底色与页面背景一致并随浅/暗主题自动切换，浅/暗主题均带内容区加权遮罩以保证小字重可读；默认仅在主页自动开启，进入文章等内页时以同款像素淡出特效关闭，手动点击开关仍可再次打开；移动端暂不启用，reduced-motion 渲染静态帧，详见 `docs/DYNAMIC_BACKGROUND.md`
- 完整静态 SEO：全站 canonical、Open Graph / Twitter 分享卡片与默认 1200×630 分享图（SVG 自动回退）、JSON-LD（WebSite / Person / BlogPosting / BreadcrumbList）、favicon 与搜索页 noindex
- 有封面的文章将封面作为标题区背景，叠加随浅/深主题变化的渐变半透明遮罩；后台提供可拖动的封面裁切预览与 X/Y 滑块，以图片中心为原点保存偏移并自适应响应式标题区
- 关于页支持作者头像、显示名称、标语、Markdown 简介和社交平台链接（带平台 logo，支持自动识别）
- 可选常见页面（默认关闭，经后台设置启用后自动进入导航与 Sitemap）：友链、项目 / 作品集、近况、书影音、资源导航、更新日志

### 2. 文章与草稿工作台

后台「文章」视图直接承载完整内容流程：**已发布 / 草稿 / 全部** 标签切换（全部视图把草稿与已发布文章混排并带「草稿」徽标），「新建文章」先创建服务器草稿并进入统一编辑器；已发布文章和草稿使用同一个 Northframe Editor 编辑器壳。原独立 Editor Lab 实验页已移除。

<p align="center">
  <img src="docs/assets/readme/admin-editor.jpg" alt="文章与草稿统一编辑器（示例文章，双栏源码与公开模板预览）" width="100%">
</p>

- Northframe Editor（[`@northframe/editor` 独立仓库](https://github.com/PolarisYu/Northframe-Editor)，在主仓库作为 `packages/editor` git submodule）：块感知无损 Markdown，即时块编辑 + 实时公开渲染，双栏源码与公开模板预览同步滚动，支持 `:::` 指令与 Gallery 斜体图注
- 公开站与后台预览共用 `@northframe/article-view` 模板壳与 `nf-prose-preview` 渲染管线
- 移动端单栏即时渲染与「编辑 / 公开预览」切换；宽屏自动源码 + 预览双栏；全屏保留分栏
- 源文保存保持硬换行、任务列表、换行符风格与未修改块；front matter 独立于编辑器正文
- 源码与双栏的 Markdown 源码区带**无损语法高亮**（标题、强调/加粗/删除线、行内与围栏代码、链接与网址、引用、列表/任务列表、分隔线、`:::` 指令），高亮层与 textarea 共用字体/换行/滚动位置，不改变任何源字符
- IndexedDB 本地恢复（按 `post:<slug>` / `draft:<slug>` 自动备份未保存修改）、草稿 SHA-256 ETag / `If-Match` 冲突重载、已发布文章修订快照
- 草稿可先保存不完整元数据；转为公开（两步确认并处理公开文章冲突）/ 转为私密（文章密码）/ 删除草稿都在编辑器里完成
- 编辑器内图片自动上传并转换 WebP，支持选择、拖拽与 **Ctrl+V 粘贴**上传；可切换图片归属为公开 `/media/` 或私有 `/private-media/`（粘贴/拖拽同样遵循该设置）
- 后台通用 Windows 8 风格右上角侧滑浮窗提示：保存（含 `Ctrl+S`）、图片/封面上传、发布、媒体、评论、设置、备份、账户安全、登录成功与注销/自动登出等关键操作均有成功/失败反馈，带关闭按钮、自动回收、悬停/聚焦暂停与可选操作按钮；公开仓库不打包音频，站点可通过 `window.__NORTHFRAME_ADMIN_CONFIG__.toastSounds` 或 `ToastProvider` 接口配置自己的提示音，并可用 `events` 为 `login` / `logout` 等事件设置独立音效（见 `docs/ADMIN.md` 与 `apps/admin/public/admin-config.example.js`）
- 公开演示后台可启用服务端演示模式（`NORTHFRAME_DEMO_MODE=true`）：保留后台浏览与 `demo-` 前缀草稿编辑（最多 10 个），拒绝已发布内容、站点设置、媒体上传、备份、账户安全、评论审核与发布/回滚等写入；可通过 `window.__NORTHFRAME_ADMIN_CONFIG__.demo` 在登录页明确展示体验账号密码/限制并预填登录表单（见 `docs/ADMIN.md`）

### 3. 完整后台控制台

<p align="center">
  <img src="docs/assets/readme/admin-overview.jpg" alt="后台概览（示例站点）" width="100%">
</p>

<p align="center">
  <img src="docs/assets/readme/admin-stats.jpg" alt="统计仪表板（示例站点）" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/admin-posts.jpg" alt="文章与草稿统一视图（示例站点）"></td>
    <td width="50%"><img src="docs/assets/readme/admin-account.jpg" alt="账号安全与 MFA / 通行密钥（示例站点）"></td>
  </tr>
  <tr>
    <td align="center"><sub>已发布 / 草稿 / 全部视图与文章管理</sub></td>
    <td align="center"><sub>TOTP 二维码、恢复码、Passkey、OIDC、会话与空闲超时</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/admin-media.jpg" alt="媒体库"></td>
    <td width="50%"><img src="docs/assets/readme/admin-settings.jpg" alt="站点设置"></td>
  </tr>
  <tr>
    <td align="center"><sub>公开/私有媒体库、派生图、引用与孤儿扫描</sub></td>
    <td align="center"><sub>构建期站点设置与变更预览</sub></td>
  </tr>
</table>

- **概览**：文章/草稿/媒体/阅读/评论/线上版本，以及最近更新
- **文章**：原地编辑、修订快照与回滚、复制为新草稿、下线、移入回收站
- **统计**：累计/篇均/最高单篇指标卡、文章阅读排行、站点内容构成双环图（文章状态 + 排名前 5 标签与其他标签占比）、分类文章分布、评论审核状态与文章明细表；仅聚合计数，不记录 IP、User-Agent 或单访客
- **媒体**：公开/私有双标签、60 张分批缩略图、多文件拖拽上传、复制 URL/Markdown/HTML、
  alt/说明元数据、引用位置、孤儿扫描与批量清理
- **评论**：待审核/已通过/已拒绝队列、批量操作、回复关系、屏蔽词
- **设置**：身份、导航、页脚、SEO、社交链接（含平台 logo 选择）、关于页面（头像/名称/标语/简介）、可选页面（友链/项目/近况/书影音/资源导航/更新日志）、浅/暗强调色、动态背景（开关/内置用例/配色/默认开启/按钮样式与文案）、差异预览、保存并发布
- **用户设置**：Windows 8 风格用户头像、用户名/密码修改、支持二维码扫描绑定的 TOTP 二次验证与一次性恢复码、WebAuthn 通行密钥（密码免输登录 / 第二因素）、可选 OIDC SSO、空闲过期时间设置、活动会话查看与吊销
- **发布**：构建日志、最近四个历史版本、按版本回滚
- **备份**：`content/`、媒体与 SQLite `VACUUM INTO` 快照，SHA-256 校验与安全恢复
- **审计**：记录 actor / action / target / 时间，不保存请求正文
- **版本信息**：展示 Northframe 与独立 Northframe Editor 的版本、工作区包版本、直接使用的开源项目与设计参考项目（含版本、许可、角色与本地内联 SVG logo）、线上发布版本与归属声明

### 4. 自建评论与留言板

文章页与 `/guestbook/` 复用同一套 SQLite 评论存储，不接第三方服务。

- 公开提交默认进入 **待审核**，管理员通过后才显示
- 支持回复已通过评论、屏蔽词、蜜罐、最短提交时间
- 按页面/IP、全局 IP 与固定上限的待审队列限流；读取评论同样限流；只保存带盐 HMAC，不保存 IP
- 正文按纯文本渲染，网站链接只接受 `https://` 并安全打开

### 5. 发布、备份与运维

- 发布构建与回滚共用单飞互斥并限流；固定参数、限时；失败保留上一个线上版本
- 静态产物经过私有/草稿 canary 与版式预览排除扫描后原子切换
- 备份归档包含内容、媒体与数据库快照，校验 tar 头/路径/大小，恢复前自动创建安全备份并支持失败回滚
- 数据库快照在下次服务启动前切换，不覆盖正在使用的 WAL 数据库；恢复后未重启前拒绝写入
- 单服务按 Host 隔离公开站与管理端，支持 Caddy 双 hostname

<p align="center">
  <img src="docs/assets/readme/admin-backups.jpg" alt="备份与恢复" width="100%">
</p>

### 6. 安全与数据边界

- 管理员密码 scrypt 哈希；控制台修改凭据需要当前密码并注销所有会话；可选 TOTP 二次验证（支持二维码扫描绑定）与恢复码、WebAuthn 通行密钥、OIDC SSO 与可配置空闲过期时间
- Session + 每会话 CSRF；管理接口仅在 Admin hostname 可达，管理 Origin 仅接受同源 `same-origin`，公共写接口仅接受公共 Origin
- Host / 路由级 Origin / Fetch-Metadata / 带固定全局桶的有界限流 / CSP / `nosniff` / frame deny
- 公开、草稿、私有内容根目录隔离，私有文章使用 article-scoped 授权；私有媒体只在渲染后的实际资源 URL 引用时放行
- 真实内容、媒体、`.env`、Session 和 SQLite 不进入 Git
- 代码中不包含任何第三方统计脚本；analytics 仅保留受限 `snippetId` 预留字段

## 五套版式示例

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/template-metro.jpg" alt="Metro Technical 版式示例"></td>
    <td width="50%"><img src="docs/assets/readme/template-editorial.jpg" alt="Editorial Serif 版式示例"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Metro Technical</strong> · 技术长文、左侧章节目录、代码与图块</sub></td>
    <td align="center"><sub><strong>Editorial Serif</strong> · 居中单栏、衬线与慢阅读节奏</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/template-swiss.jpg" alt="Swiss Research 版式示例"></td>
    <td width="50%"><img src="docs/assets/readme/template-photo.jpg" alt="Photo Journal 版式示例"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>Swiss Research</strong> · 编号章节、研究表格、公式与折叠目录</sub></td>
    <td align="center"><sub><strong>Photo Journal</strong> · 大标题引导、拍立得堆叠与画廊</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/assets/readme/template-log.jpg" alt="Project Log 版式示例" width="72%">
      <br><sub><strong>Project Log</strong> · 进度节点、状态清单与工程开发日志</sub>
    </td>
  </tr>
</table>

## 特色功能

<table>
  <tr>
    <td width="50%"><img src="docs/assets/readme/feature-gallery.jpg" alt="Photo Journal 摄影画廊（平铺模式）"></td>
    <td width="50%"><img src="docs/assets/readme/feature-structured.jpg" alt="宽表格、代码与公式渲染"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>摄影画廊</strong> · 翻阅/平铺双模式、拍立得堆叠与灯箱</sub></td>
    <td align="center"><sub><strong>研究型排版</strong> · 宽表格、代码、公式与多语言段落</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/readme/feature-guestbook.jpg" alt="留言板（示例留言）"></td>
    <td width="50%"><img src="docs/assets/readme/feature-comments-admin.jpg" alt="评论审核后台"></td>
  </tr>
  <tr>
    <td align="center"><sub><strong>留言板</strong> · 纯文本评论、回复与审核后展示</sub></td>
    <td align="center"><sub><strong>评论审核</strong> · 待审核/已通过/已拒绝、批量操作与屏蔽词</sub></td>
  </tr>
</table>

## 项目结构

```text
apps/
  web/        Next.js 16 静态公开站、版式预览、评论组件
  admin/      Vite + React 管理后台、Northframe Editor 写作台
  service/    Fastify 5、SQLite、媒体/草稿/评论/发布/备份 API
packages/
  article-view/ 公开站与后台预览共享的 5 套文章模板壳
  content/    Zod 内容与站点设置 schema、Markdown 加载
  editor/     独立块感知 Markdown 编辑器（适配器、锚点同步滚动、即时预览）
  ui/         共享设计 token、组件与 Markdown 渲染
docs/          架构、部署、后台、媒体、编辑器、交接文档
examples/      合成公开/私有/草稿测试内容
scripts/       构建规范化、产物隔离与安全扫描
```

`content/` 与 `storage/` 保存真实内容和运行时数据，均被 Git 忽略。

## 快速开始

要求 Node.js **24+**、npm **11+**。首次克隆后先初始化编辑器 submodule：

```sh
git submodule update --init --recursive
npm install
npm run dev
```

| 地址 | 用途 |
| --- | --- |
| <http://localhost:3000> | 公开前台与版式实验室 |
| <http://127.0.0.1:5173> | 管理后台 |
| <http://localhost:4100/api/v1/health> | 服务健康检查 |

初始化管理员：

```sh
npm run hash-password --workspace @northframe/service
```

把用户名和哈希写入根目录 `.env` 中的 `NORTHFRAME_ADMIN_USERNAME` /
`NORTHFRAME_ADMIN_PASSWORD_HASH`，然后重启服务。开发端口默认只绑定回环地址。

## 验证

```sh
npm run typecheck
npm test
npm run test:production-build
```

当前测试覆盖（2027-01-02，`dev`）：Service **150**、Admin **60**、Web **100**、
Content **17**、Editor **27**、根脚本 **3**（共 **357** 项）。覆盖动态背景设置/引擎与滚动复位、触摸导航后顶栏自动收起、代码块与
移动目录、定时备份/保留策略、自校验异地备份同步、关于页与社交平台 logo、可选页面、大文本文章保存
gzip 请求与解压上限、编辑器自动/手动布局与公开站版式预览、后台浮窗提示/自定义提示音配置等回归；生产构建会检查私有/草稿金丝雀、sourcemap 和版式预览路由/素材是否被
正确排除；CI 会对 `dev`/`main` 执行同样的门禁，并初始化编辑器 submodule。

## 文档

- [`docs/ADMIN.md`](docs/ADMIN.md) — 后台 A–F 阶段、决策与验收
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) — 技术栈、架构与命令手册
- [`docs/IR_EDITOR.md`](docs/IR_EDITOR.md) / [`docs/NORTHFRAME_EDITOR.md`](docs/NORTHFRAME_EDITOR.md) — Northframe Editor 行为与架构迁移
- [`packages/editor/README.md`](packages/editor/README.md) — 独立编辑器适配器 API 与其他博客接入指南（独立仓库：<https://github.com/PolarisYu/Northframe-Editor>；主仓库通过 git submodule 固定版本）
- [`docs/MEDIA.md`](docs/MEDIA.md) — 上传、WebP、派生图、媒体库与恢复
- [`docs/DRAFTS.md`](docs/DRAFTS.md) / [`docs/PUBLISH.md`](docs/PUBLISH.md) — 草稿与发布管线
- [`docs/TEMPLATES.md`](docs/TEMPLATES.md) / [`docs/DIRECTIVES.md`](docs/DIRECTIVES.md) — 版式与指令
- [`docs/PRIVATE.md`](docs/PRIVATE.md) / [`docs/AUTHENTICATION.md`](docs/AUTHENTICATION.md) — 私有内容与认证
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Caddy、systemd 与发布部署
- [`docs/MCP.md`](docs/MCP.md) — MCP 严格作用域、审批模型与 Streamable HTTP 协议端点（默认关闭）
- [`SECURITY.md`](SECURITY.md) / [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md)

## 已知边界

- 旧博客数据在观察期内保留为回滚目标，后续下线需单独批准
- MCP 已实现独立 Bearer 凭证、公开只读工具、草稿读写、人工审批发布/回滚与公开媒体元数据；默认关闭，评论审核/统计工具仍为可选项
- 备份恢复的完整替换流程已在一次性本地副本演练通过（2026-12-20），定时备份与保留策略已实现
- 统一后的文章编辑器使用紧凑工具栏，真实 360px 设备体验需要继续复核
- 私有文章运行页暂未接入站点设置

## 开源协议

本项目采用 [MIT License](LICENSE)。选择 MIT 的原因：

- 个人博客和自托管发布工具更适合低摩擦、可学习的开源协议
- 允许他人参考、修改和二次分发，同时保留版权与免责声明
- 与 Next.js、React 等依赖的 MIT 生态兼容
- 独立编辑器包 `@northframe/editor` 与共享模板壳 `@northframe/article-view` 同样使用 MIT 便于其他博客适配
- 如果你未来希望禁止闭源商用/托管服务，可以再改为 AGPL-3.0；当前阶段 MIT 更合适

## 参考与致谢

- [NextMe](https://github.com/hamster1963/NextMe) — 前台视觉与内容组织参考
- Northframe Editor 的设计参考了 Vditor 的 IR/SV 交互模式，但采用独立块感知内核并已移除 Vditor 依赖
- [Next.js](https://nextjs.org/) · [Fastify](https://fastify.dev/) · [sharp](https://sharp.pixelplumbing.com/)
- 参考站点：<https://buycoffee.top/>

第三方依赖声明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
