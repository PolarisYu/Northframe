# Northframe Editor（独立编辑器项目）

状态：编辑器已抽离为独立仓库 `PolarisYu/Northframe-Editor`（2027-01-01，
<https://github.com/PolarisYu/Northframe-Editor>，Gitea 镜像
`Polaris_Yu/Northframe-Editor`），独立维护源码、测试、CI 与 `v0.1.0` tag；
Northframe 主仓库通过 `packages/editor` git submodule 固定提交（当前 `8687bbf`，
2027-01-02 长文性能优化），workspace 包名、构建路径与发布流程保持兼容。
此前的 `v0.1.2` 编辑修复仍在 `60126f3` / `231db88`；`v0.1.3` 补丁（2027-01-02）
包含长文章性能优化 `8687bbf`。

目标：在发布前最后一个优化节点，完成编辑器重构，解决旧 Vditor 包装层遗留的预览版式
不一致、双栏无法同步滚动、图片被拉伸/比例异常与即时渲染体验问题，并把编辑器做成通用、
可独立演进的包，方便其他博客系统通过适配器复用。

## 结论与架构

- 研究了 Vditor 4.0.1 源码（IR/SV 模式、工具栏、上传、序列化保真），将其作为交互蓝本，
  但放弃 contenteditable + Lute 作为内容事实模型：Lute 无法内联表示 Northframe `:::`，
  HTML→Markdown 往返会丢硬换行/放大任务列表空格，且是预览漂移与同步滚动缺失的根源。
- 新内核为**源码偏移无损的块模型**（`packages/editor`）：块扫描标题、段落、fence、
  `:::` 指令、列表、引用、表格、公式、分隔线、Setext 标题；块编辑只替换该段源码，
  不经过 HTML→Markdown 往返。旧 Vditor/Cherry/CodeMirror 包装、Lute 序列化/安全层、
  自托管 vendor 资源与专属测试依赖已全部移除。
- **共享文章模板壳** `@northframe/article-view`：5 套模板 DOM 结构同时供公开站与后台
  预览使用；公开站注入 Next Link/ViewCounter/公开 TOC/Photo Journal 画廊/Project Log
  节点，后台预览注入惰性预览元素与 `@northframe/editor` 的锚点正文块。模板/prose CSS
  仍分别由公开站 `globals.css` 与后台 `nf-prose-preview` / `article-preview.css` 镜像承载，
  已统一为公开站 960px 视口断点并修正图片、指令、公式与代码样式；后续可继续把 CSS 也
  抽进共享包。
- **预览管线**：后台编辑页始终加载 `preview-prose.css` 与 `article-preview.css`（不再
  依赖懒加载工作台 chunk）；Markdown 使用公开站同一 `@northframe/ui/markdown` 清洗/
  KaTeX/Mermaid/ directives 管线。图片带低优先级 `max-width:100%; height:auto` 保护，
  实测宽图 2:1、竖图 1:2、方图 1:1 均保持原始宽高比。
- **即时渲染**：`instant` 模式渲染真实公开模板结构与块锚点；点击任意块原位替换为
  与正文同样式的内联 Markdown textarea（无卡片、无 Done/Cancel 确认步骤），输入即时
  同步源码，失焦或点击另一块提交并切换，Enter 拆分新段落，段落开头 Backspace 与上一段
  合并（空的新建段落按 Backspace 删除并回到紧邻的前一块），Escape 撤销当前块编辑；
  底部按钮新增块。工具栏（H1–H3/强调/链接/图片/表格/引用/列表/代码/撤销重做/全屏/
  同步开关）使用 14–18px 可读字号/图标与 38×36px 点击区；`:::tip`、`:::gallery`、
  斜体图注、代码、表格、公式均按完整块编辑并在预览中正确渲染。
- **双栏同步滚动**：左侧源码软换行（`pre-wrap`、无横向滚动）+ 行号栏，按隐藏镜像测量
  折行后的视觉行高；右侧公开模板预览隐藏文章侧边目录栏，源码与预览按内容相对块锚点
  顶部双向映射（模板头部仅保留在源码第 1 行，后续块顶部与预览视口顶部对齐），处理块内
  插值、块间空白、首尾钳制与程序化滚动防反馈。
- **统一文章编辑器（草稿并入「文章」）**：原独立的 Editor Lab 工作台已于 2026-12-24
  合并到 `apps/admin/src/article-editor.tsx` 并移除；同一编辑器壳同时服务已发布文章与
  服务器草稿，保留草稿新建/打开/保存、`If-Match` 冲突状态、公开/私密发布校验、
  草稿删除、front matter 模板切换（front matter 保持在编辑器正文之外并重新拼接）、
  IndexedDB 本地恢复（按 `post:<slug>` / `draft:<slug>`）与自动/手动布局。
- **通用适配器**：`EditorAdapter` 注入 Markdown 渲染、预览模板、图片上传与本地化文案；
  `--nfe-*` 主题变量带中性 fallback；`packages/editor/README.md` 给出其他博客接入示例。

## 新增/修改位置

- `packages/editor`（git submodule → `PolarisYu/Northframe-Editor`，`@northframe/editor`）：
  核心纯函数、React 组件、样式、测试与 README。
- `packages/article-view`（`@northframe/article-view`）：共享模板壳组件与 README。
- `packages/ui/src/markdown.tsx`：新增 `bare` 选项供宿主 `.prose` 容器复用。
- `apps/web/components/article-templates.tsx`：改用共享模板壳，公开站测试保持通过。
- `apps/admin/src/article-editor.tsx`、`posts-panel.tsx`、`admin-routes.ts`、
  `northframe-editor-adapter.tsx`、`northframe-editor-preview.tsx`：文章与草稿
  统一编辑、已发布/草稿/全部列表、新建文章与路由。
- `apps/admin/src/editor/`（Editor Lab 工作台文件 `northframe-workbench.*`、
  `index.ts`、`workbench.css`、`editor-workbench.css`、合成长文档已于 2026-12-24
  删除）：保留 `editor-layout.ts`、`layout-controls.*`、`recovery.ts`（schema 2，
  按文档键控）与预览 CSS。
- `apps/admin/src/editor/article-preview.css`、`styles.css`、`apps/admin/index.html`、
  `apps/service/src/app.ts`：共享预览样式/断点/图片修复、移除 Vditor 图标脚本与
  内联脚本哈希逻辑、清理旧 `.article-vditor` 样式。
- 删除：`markdown-editor.tsx`、`article-preview.tsx`、`vditor-workbench.*`、
  `vditor-serialization.ts`、`vditor-security.ts`、`article-ir-templates.css`、
  `caret-scroll.ts`、旧百分比 `scroll-sync.ts`、对应旧测试、`scripts/check-vditor-fidelity.mjs`、
  `scripts/stage-vditor-assets.mjs`、`apps/admin/public/vendor/vditor`、admin `vditor`
  依赖与 stage-assets 脚本、根 `check:editor-fidelity` 脚本。

## 已验证

- `npm run typecheck` 全工作区通过。
- `npm test`：**348/348**（root 3、admin 56、service 145、web 100、content 17、editor 27）。
- `npm run test:production-build` 通过（634 个公共产物文件，无泄漏/sourcemap；admin
  chunk 显著减小）。
- 2027-01-02 长文性能优化验证（独立编辑器提交 `8687bbf`，主仓库 `dev` 更新
  submodule 指针；合成/临时长文基准约 85k 字符、2,035 行、735 块，仅本地测试不入库）：
  - 根因：即时模式每次按键重渲染全部块并逐块调用完整 Markdown/KaTeX/高亮管线，旧版
    Node SSR 基准 735 块合计约 2.2s，且后台预览每次按键对全文 `prepareMarkdown` 重建
    目录约 120–200ms；源码/双栏模式还每键重建全文高亮与所有行测量 DOM。
  - 修复：预览块按内容 + adapter 渲染函数 memo，React key 基于块内容（当前活动块
    保留 block id）避免插入/删除行时未改块重挂载；后台预览目录改为按块缓存增量
    `collectPreviewToc`（只解析被编辑块，当前块键不被淘汰）；源码高亮按行 memo，
    行号镜像/高度在同行数编辑时只重测变更行，跨行/宽度变化才全量重建。
  - 浏览器实测（Chrome headless + Vite，本地临时夹具）：点击进入末尾段落编辑与 6 次
    输入期间即时模式 `renderMarkdown` 调用 **0 次/键**（优化前点击 734 次、6 键累计
    4,404 次）；双栏逐字输入每次仅重渲染当前块（6 键 7 次含换行）；目录增量收集约
    0.2ms/键（旧全文解析约 120–200ms）；2,034 行行号高度与镜像误差 0 行，滚动同步
    正常工作，无运行时错误；临时基准文件已清理、未入库。
- 2026-12-31 编辑器修复验证：`npm run typecheck` 全工作区通过；`npm test` **338/338**
  （editor 26），新增双栏源码↔预览锚点顶部绝对坐标往返测试与空新建段落 Backspace
  回到紧邻前一块的回归测试。此两项本次仅做单元/逻辑回归，尚未重新做浏览器实测。
- `npm audit --omit=dev`：仍为既有 KaTeX 嵌套依赖 3 条 low（文档已记录，不处理）。
- Chrome CDP 浏览器实测（2026-12-24：1440×1100 Editor Lab + 此前 1280×1100、390×844 回归；Editor Lab 界面随后于当日合并到「文章」视图并移除，以下保留为历史验收记录）：
  - 2026-12-24 反馈修订：工具栏图标/字形 14–18px、按钮 38×36px 可读；即时模式点击块
    直接内联编辑（37px 行高无卡片/确认按钮），输入中文/ASCII 即时更新，Enter 拆分新段落
    并聚焦，段落开头 Backspace 合并上一段，Escape 回退，点击另一块提交并切换；双栏源码
    软换行且行号随折行高度对齐，右侧预览无文章目录栏；双向同步滚动保持；无运行时错误。
  - 已发布文章：共享 `template-metro`/Photo Journal 模板校验、`:::tip`/Gallery 斜体图注、
    即时块编辑/实时渲染/加粗工具/点击切换块、上传 PNG 自动转 WebP 并插入源码、
    保存后服务器文章包含上传图片 Markdown、全屏进入/退出、双栏双向同步滚动、图片比例
    保持 2:1/1:2/1:1、手机公开预览标签页无工具栏且无横向溢出。
  - Editor Lab：新编辑器加载、即时编辑、服务器草稿新建与保存、front matter 不进入正文
    预览、双栏、右侧完整模板预览、全屏、手机无横向溢出、无运行时错误。
  - 2026-12-24 Editor Lab 布局修订：移除残留 Vditor CSS 导致的宽屏双栏 600px 两列挤压，
    桌面双栏铺满 1200px 工作区（600px + 600px，高 850px）；移动端 390×844 下编辑区随
    文档高度展开，触摸滑动编辑区/工具栏/活动输入框均正常滚动页面（内部无滚动陷阱），
    页面无横向溢出。

## 后续可选项（不影响合入 dev）

1. 将 `globals.css` 中的文章模板/prose 规则也抽入共享 CSS，彻底消除后台样式镜像。
2. 块拖拽排序、多块选择、协作编辑与 npm 发布流水线（编辑器独立仓库已完成抽离）。
3. 真机 iOS/Android 中文 IME、键盘/安全区与持续输入验收。
4. 合并 `main` 需所有者明确确认；生产/演示站部署按既有流程另行确认。
