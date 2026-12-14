# Northframe

**A sharp, content-first publishing system.**

[English](README_EN.md) · 简体中文

Northframe 是 Polari_S_tation 背后的新一代博客发布系统。公开前台由 Next.js
静态生成，私有写作与统计由一个小型服务承担。视觉语言结合 NextMe 的留白、
文字层级与 Metro 的直角、网格、细线和克制动效。

> **Alpha 已发布：`v0.1.0-alpha.3`（2026-12-12）。** 现有 VanBlog 继续作为唯一
> 线上博客，未重启、未替换，也未关停；本版本只部署在私网 staging。
> README 中出现的未来架构与 MCP 设计不代表功能已经完成。

## 当前进度（2026-12-12，`v0.1.0-alpha.3`）

- Staging（私网）：`https://alpha.polaristation.fun` / `https://alpha-admin.polaristation.fun`
- 仓库：`dev` 与 `main` 均包含本版本；release tag 为 `v0.1.0-alpha.3`

### 已实现并验证

- Metro × NextMe 首页、归档、文章、搜索、关于和工具页面；主页/归档卡片自动显示
  封面图（front matter `cover`）或正文第一张可用照片的 16:9 缩略图
- 5 个独立、可交互的版式预览：技术长文、Serif、研究、摄影集、项目日志
- 摄影画廊全屏浏览、上一张/下一张、方向键、Escape 和滚动恢复
- 严格的 YAML 与文章元数据 schema，公开/私有/草稿内容根目录隔离
- 原始 HTML 白名单消毒、危险 URL 与嵌入内容过滤
- 基于 Node.js 内置 SQLite 的文章累计浏览数，不持久化 IP/User-Agent
- Host、Origin、Fetch Metadata、请求限流、安全响应头与静态 HTML CSP 哈希
- 公开 RSS、Sitemap、搜索与文章 URL 统一生成
- 管理员 scrypt 密码哈希、独立 Session、CSRF、登录限流、过期与凭据轮换吊销
- Public/Admin 独立 hostname 认证边界，以及多标签页登录状态同步
- 管理后台登录/注销和权限状态页；媒体上传、版本化草稿写入与发布操作均已开放
- 隔离 Vditor 4.0.1 IR Editor Lab：原位渲染、自托管资源、IndexedDB 恢复、
  96 节长文验证、旧文章往返保真、远程图片 CSP 拦截，以及按设备/窗口自动
  选择单栏 IR 或桌面源码+预览双栏、手机底部工具栏
- 认证媒体上传：sharp 自动旋转、限制长边 2560、压缩为 WebP、内容寻址存储，
  并通过 `/media` 以一年 immutable 缓存提供；Photo Journal 使用 960/1600
  长边派生图避免反复解码原图，灯箱仍保留原图；媒体列表与引用安全删除
  （被公开文章或草稿引用时 409 并给出引用位置）及工作台媒体面板
- 独立媒体库页面：公开图床 / 私有媒体双标签、60 张分批缩略图、搜索与排序、
  多文件与拖拽上传、URL/Markdown/HTML 复制、可编辑 alt/说明
  （`storage/media-library.json`）、引用位置、孤儿扫描与确认后批量清理；
  私有媒体缩略图只经管理员认证路由提供
- 自建评论与留言板：同一 SQLite 存储，公开提交先进入待审核，支持回复、
  屏蔽词、蜜罐、最短提交时间与 IP 哈希限流（不保存 IP）；后台提供批量
  通过/拒绝/删除，文章页与 `/guestbook/` 复用同一 API（`docs/ADMIN.md`）
- 版本化服务器草稿：独立 `content/drafts/`、原子写入、SHA-256 ETag/`If-Match`、
  409 冲突保护、admin-only no-store API；工作台文档面板已接入新建/打开/保存、
  冲突重载与 IndexedDB 关联恢复（`docs/DRAFTS.md`）
- 发布管线：草稿严格 schema 校验后转为公开，固定参数串行 Next.js 构建 +
  canary/版式排除扫描 + 原子切换与回滚，控制台发布面板可操作
  （`docs/PUBLISH.md`）
- 密码保护私有文章：article-scoped 授权 cookie、密码轮换吊销、解锁限流、
  共享渲染管线 no-store 输出；公开转私密自动移除公开源文件
- 私有媒体：独立存储 + `/private/<slug>/media/...` 按 grant 与正文引用双重
  校验交付，公开路由不可访问；工作台可切换图片归属
  （`docs/PRIVATE.md`）
- 按文章版式模板：front matter `template` 选择 Metro 技术长文、Editorial Serif、
  Swiss Research、Photo Journal、Project Log 五套排版；写作仍是普通 Markdown，
  工作台提供版式选择器；目录/标题共用 AST 锚点，Photo Journal 支持平铺、
  拍立得翻阅，照片配文统一左对齐和字距，不把独立斜体段落解释为图注；
  全站正文图片支持单击放大（`docs/TEMPLATES.md`）
- 结构化写作：白名单 `:::tip / note / info / warning / danger / success /
  details / gallery` 指令，共享消毒管线渲染，工作台提供结构化预览
  （`docs/DIRECTIVES.md`）
- 代码块高亮：`rehype-highlight + lowlight`，公开文章注册 192 种语言并支持
  自动检测；高亮节点仍经白名单消毒，样式使用共享主题变量。后台结构化预览
  使用 37 种常用语言，避免编辑器下载完整语法包
- 数学与图表：`remark-math + rehype-katex` 输出原生 MathML，无需外部字体；
  Mermaid 在含图页面按需加载并输出 SVG，失败时保留源码；两者都保留消毒边界
- 5 篇版式示范文章随公开示例内容发布，覆盖全部模板与结构化指令，可直接作为写作参考
- 控制台聚合阅读统计（不含任何单访客数据）
- 初步生产部署：同一 Fastify 服务按 Host 隔离公开站与 Admin 静态资源，附
  Caddy 双 hostname、systemd 与环境模板
- 静态构建预生成 Brotli/Gzip 副本，哈希资源一年 immutable 缓存；本地生产首页
  首屏约 162 KB（Brotli）
- Windows 下 Next.js 16 RSC 静态导出路径问题的构建期规范化及回归测试
- 基础动效：主题切换交叉淡入、折叠区高度过渡、照片接近视口后懒加载淡入；
  画廊翻阅/平铺保留位移、旋转和外框过渡，不再非等比挤压照片或在交接时闪烁；
  克隆层作为整体淡出，避免照片相互透出，滚动/视口变化时立即完成交接；
  `prefers-reduced-motion` 下自动降级
- 正式构建排除版式实验室的路由、导航入口和演示素材

当前验证结果：

- 126 个单元/接口/安全测试通过
- 类型检查与生产构建通过
- 评审构建包含 24 个静态页面/端点；正式构建包含 18 个（其中 8 篇示例文章，含 5 篇版式示范）
- 公开产物私有/草稿金丝雀扫描通过
- `npm audit --omit=dev` 当前报告 4 个低危传递依赖（KaTeX 上游版本；当前使用 trust:false + MathML 缓解，不等同完整安全认证）

### 尚未完成，不能视为可用功能

- Vditor IR 的长期真机写作体验与持续性能观察
- 私有阅读页模板对齐、草稿修订历史与 diff、嵌套指令与 EXIF 元数据提取
- 公式与 Mermaid 的全量视觉回归快照
- VanBlog 数据迁移器与真实媒体迁移
- MCP 服务实现；目前只有权限和协议设计文档
- 面向生产的正式切换（DNS/流量切换需单独批准与演练）

管理后台目前具备**管理员认证、概览工作台、文章列表与原位编辑、独立媒体库、Editor Lab、媒体上传与引用安全删除、版本化草稿、私有文章/私有媒体、发布/历史版本回滚、构建期站点设置、用户凭据设置、自建评论/留言板审核、备份恢复、审计日志，以及聚合阅读统计**。概览汇总公开/未列出/草稿、媒体存储、累计阅读、待审核评论、线上版本与最近更新；右上角使用 Windows-8 风格用户磁贴，下拉菜单提供用户设置、站点设置和注销。用户设置可修改控制台用户名/密码，需要当前密码并会注销所有会话；环境变量凭据作为找回入口，变更后会自动清除数据库覆盖。站点设置页支持身份、导航、页脚（含 credit/copyright/ICP）、SEO、社交链接和浅/暗强调色，提供变更预览与“保存并发布”；保存只写入 `content/site.yaml`，公开站需要重建后更新。评论使用同一 SQLite 服务：公开提交先进入待审核，后台支持通过/拒绝/批量操作、回复和屏蔽词，不保存 IP；文章页与 `/guestbook/` 留言板复用同一套存储。运维页支持创建/下载/校验/恢复 tar.gz 备份（含 content、媒体与 SQLite 快照，恢复前自动安全备份，数据库快照在下次重启生效）、保留最近四个历史发布版本并直接回滚，以及记录 actor/action/target/时间且不保存正文的审计日志。analytics 当前仅保留受限的 `snippetId` 预留字段，不加载第三方统计；MCP 仍为设计阶段，账号页只展示规划中的作用域和禁用的凭证入口。私有文章运行页尚未接入站点设置。发布操作只更新 Northframe 自己的产物目录，不会触碰 VanBlog。

编辑器目前使用 Vditor 4.0.1 IR：移动/触屏为单栏即时渲染，宽屏桌面为 Markdown 源码 + 渲染预览，可手动切换自动/单栏/双栏。运行资源全部自托管、不使用外部 CDN；IndexedDB 本地恢复、自适应布局与移动端光标/工具栏处理已实现。编辑器内的公式与 Mermaid 由 Vditor 自带渲染；公开站现使用 KaTeX MathML 与按需加载的 Mermaid SVG，仍缺少全量视觉回归快照。早期 Cherry Workbench 曾完成桌面验收，因 Cherry Core 不提供 Typora 式逐行即时渲染（IR），当前已切换到 Vditor IR；Cherry 与 CodeMirror 源码保留为未接入的回退方案。详见 `docs/IR_EDITOR.md`。

源码保真与远程图片策略也已补齐：保存路径修复了硬换行丢失和任务列表空格增长；20 篇旧 VanBlog 文章往返后全部收敛、渲染文本无差异；管理页 CSP 阻止 IR 加载任意外站图片。图片上传会在服务端经 sharp 自动旋转、限制长边 2560 并转为 WebP，按内容哈希去重，静态文件使用一年 immutable 缓存。真机中文 IME、移动键盘与持续性能已有初步确认，长期观察仍在进行。详见 `docs/IR_EDITOR.md`、`docs/MEDIA.md` 与 `docs/SESSION_HANDOFF.md`。

## 核心原则

- Markdown 文件是文章、草稿和页面的唯一事实源。
- 公开文章静态生成，文章阅读路径不依赖数据库。
- 真实内容、草稿、凭据、Session 和上传媒体不进入 Git。
- 私有文章与公开构建隔离，不能通过“构建后删除文件”代替隔离。
- 第一版不包含评论、Redis、PostgreSQL、Waline 或常驻 Kroki 服务。
- 安全控制与测试属于功能本身，而不是上线前的补充工作。
- 未经明确确认，不执行旧博客关停或线上切换。

## 工作区结构

- `apps/web`：Next.js 静态公开前台与版式实验室
- `apps/admin`：认证控制台与 Editor Lab，含草稿、媒体、私有文章、发布与统计
- `apps/service`：Fastify 静态托管、统计、写作 API、私有交付与发布管线
- `packages/content`：内容 schema 与 Markdown 加载
- `packages/ui`：共享 Metro 设计 token 与基础组件
- `examples/content`：合成的公开/私有/草稿测试内容
- `scripts`：构建规范化、产物隔离与安全检查

真实内容放在 `content/`，运行时状态放在 `storage/`；两者均被 Git 忽略。

## 环境要求

- Node.js 24
- npm 11 或更新版本

依赖使用精确版本和 npm lockfile。SQLite 使用 Node.js 内置 `node:sqlite`，
不需要原生数据库模块。

## 本地运行

```sh
npm install
npm run dev
```

本地回环地址：

- 公开前台：http://localhost:3000
- 版式实验室：http://localhost:3000/design/
- 管理后台登录页：http://127.0.0.1:5173
- 服务健康检查：http://localhost:4100/api/v1/health

开发阶段仅绑定回环地址，不要将当前进程暴露到局域网或公网。

## 版式实验室

目前提供以下独立页面：

- `/design/metro-technical/`：工程长文、代码、表格、目录和提示块
- `/design/editorial-serif/`：衬线长文、引用、图注和慢阅读节奏
- `/design/swiss-research/`：章节编号、研究表格、公式与图形输出区域
- `/design/photo-journal/`：摄影集、混合比例图片、EXIF 与交互画廊
- `/design/project-log/`：进度、里程碑、问题与方案对比

预览文件使用 `page.preview.tsx` 和 `layout.preview.tsx`。正式构建会通过
`pageExtensions` 排除这些路由、对应导航和专用素材。需要生成评审版本时：

```powershell
$env:NORTHFRAME_INCLUDE_DESIGN_PREVIEWS='true'
npm run build --workspace @northframe/web
```

## 检查与测试

```sh
npm run typecheck
npm test
npm run test:artifacts
```

另外：

```sh
npm run test:production-build
```

该命令会重新生成不含版式实验室的正式产物，并验证对应路由、导航和素材
均未进入输出目录。产物扫描还会检查私有/草稿金丝雀与浏览器 sourcemap。

## 文档导航

- `AGENTS.md`：后续 coding agent 的快速入口与项目硬约束
- `docs/SESSION_HANDOFF.md`：最新暂停点、已验证状态与下一步接手说明
- `docs/DESIGN_SYSTEM.md`：统一设计 token、组件映射和 UI 一致性验收规则
- `docs/IR_EDITOR.md`：Typora 式 IR 编辑器原型、验证结果与验收门槛
- `docs/DRAFTS.md`：版本化草稿 API、存储、冲突模型与工作台接入
- `docs/PUBLISH.md`：草稿公开、扫描构建、原子切换与回滚
- `docs/PRIVATE.md`：密码保护文章、article-scoped 授权、私有媒体
- `docs/TEMPLATES.md`：按文章版式模板与写作规则
- `docs/DIRECTIVES.md`：`:::` 提示块、折叠块与画廊语法
- `docs/MEDIA.md`：媒体上传、WebP 压缩、存储与静态服务
- `docs/DEPLOYMENT.md`：生产部署、Caddy、systemd、验证与回滚
- `docs/ALPHA_RELEASE.md`：首个 Alpha 的范围、发布门禁与 staging 清单
- `docs/DEVELOPMENT.md`：完整技术栈、架构、功能状态、命令与接手手册
- `docs/ADMIN.md`：后台控制台的阶段计划、决策与安全要求
- `docs/AUTHENTICATION.md`：管理员初始化、Session、CSRF 与认证边界
- `SECURITY.md`：安全边界与 alpha 安全验收要求
- `docs/ROADMAP.md`：实施阶段及旧博客切换限制
- `docs/EDITING_AND_TYPOGRAPHY.md`：长文移动编辑、渲染与模板要求
- `docs/OPEN_SOURCE_REFERENCES.md`：可复用开源项目与选型依据
- `docs/MCP.md`：模型接入的权限、协议与安全设计
- `docs/KNOWN_ISSUES.md`：上游问题及已验证的临时解决方案

## 参考项目

- NextMe：https://github.com/hamster1963/NextMe
- 参考站点：https://buycoffee.top/

NextMe 作为独立只读参考仓库，不加入 Northframe 的 npm workspaces。
第三方声明见 `THIRD_PARTY_NOTICES.md`。
