# Northframe Editor（独立编辑器项目）

分支：`feature/northframe-editor`（尚未合并 `dev` / `main`）。

目标：在发布前最后一个优化节点，完成一次编辑器重构，解决 Vditor IR 包装层遗留的
预览版式不一致、双栏无法同步滚动、图片被拉伸/比例异常与即时渲染体验问题，并把编辑器
做成通用、可独立演进的包，方便其他博客系统通过适配器复用。

## 结论与原则

- **不再在 Vditor 包装层上叠加 CSS/运行时补丁**。新的实现基于对 Vditor 4.0.1
  源码（`node_modules/vditor/src`，MIT）的研究：保留 IR/SV 双模式、工具栏、上传、
  明确序列化等交互经验，但放弃 contenteditable + Lute 管线作为内容事实模型。
- 以**源码保留的块模型**为唯一事实源：块带有精确字节/行偏移，块编辑只替换该段源码，
  不经过 HTML → Markdown 往返，因此硬换行、任务列表、自定义 `:::` 指令、CRLF/LF
  和无修改块都不会被 Lute 重写。
- 公开站渲染管线、后台预览、即时渲染与双栏预览使用同一套宿主渲染器（由适配器注入）。
  Northframe 参考适配器直接使用 `@northframe/ui/markdown` 与 `nf-prose-preview` /
  `article-preview.css` 模板样式，不再需要维护第二套 Markdown 渲染逻辑。
- 双栏滚动同步改为**内容块锚点映射**，不再按滚动百分比同步：源码当前行经块范围映射到
  渲染块的位置与块内进度；反向由预览块几何反推源码行，支持模板头部、块间空白、首尾
  钳制和程序化滚动防抖/防反馈。
- 预览模板断点与公开站一致：移除了预览面板内的 `container-type/container query`，
  改为和公开站相同的 960px 视口媒体查询；`nf-prose-preview` 样式在后台编辑页始终
  加载（之前只在懒加载的工作台 chunk 里导入，导致普通文章编辑页预览缺少图片、
  prose 与 KaTeX/代码块样式）。同时给图片增加低优先级 `max-width:100%; height:auto`
  安全规则，实测宽图/竖图保持原始宽高比，不再被拉伸。

## 当前实现

- `packages/editor`（`@northframe/editor`）：独立包，核心不依赖 Northframe 业务代码。
  - `src/document.ts`：无损块扫描（fence、`:::` 指令、标题、列表、引用、表格、公式、
    分割线、段落）、偏移替换、块删除/追加、EOL 保持。
  - `src/commands.ts`：纯函数格式化命令（标题、加粗、斜体、删除线、行内/块代码、
    引用、列表、任务列表、链接、图片、表格、分隔线），带选区结果。
  - `src/scroll-sync.ts`：锚点双向滚动映射纯函数。
  - `src/react/Editor.tsx`：公开 React 组件，支持 `instant` / `source` / `split` /
    `preview` 四种模式、历史撤销/重做、图片上传（选择/粘贴/拖放）、全屏回调、同步滚动开关。
  - `src/react/SourceEditor.tsx`：固定行高无折行源码编辑器 + 行号栏。
  - `src/react/PreviewPane.tsx`：由模板渲染器调用锚点渲染助手，支持即时模式注入当前编辑块。
  - `src/styles.css`：带 `--nfe-*` fallback 的命名空间样式，供其他博客覆盖主题。
  - `README.md`：适配器 API、其他博客接入示例、主题变量与后续路线。
- Northframe 参考适配器：
  - `apps/admin/src/northframe-editor-adapter.tsx`
  - `apps/admin/src/northframe-editor-preview.tsx`
- 已替换的入口：`apps/admin/src/article-editor.tsx` 的已发布文章正文编辑区。
  保留原有元数据表单、保存/冲突/修订/下线/删除与全屏；即时模式对应单栏「编辑」，
  双栏为「源码 + 完整公开版式预览」，手机端「编辑 / 公开预览」切换继续保留。
- `packages/ui/src/markdown.tsx` 增加 `bare` 选项：允许宿主已有 `.prose` 模板容器时
  省去每块重复的 `.prose` 包裹，避免模板日志时间线等样式重复嵌套。

## 已验证（本地分支）

- `npm run typecheck` 通过（含 `@northframe/editor`）。
- `npm test --workspace @northframe/editor`：14/14 通过。
- `npm run build --workspace @northframe/admin` 通过。
- 本地 Chrome CDP 实测（1280×1100 与 390×844，合成文章含 12 节长文、宽/竖/方图、
  `:::gallery` 斜体图注、`:::tip`、代码、表格、公式）：
  - 即时渲染显示真实公开模板结构（`.nf-article-preview.nf-prose-preview`），
    Gallery 图片下方斜体文字正确成为图注；
  - 点击段落块进入原位编辑 → 实时渲染更新 → 完成提交；新增块、取消回退正常；
  - 双栏左右宽度各半，源码/预览同步滚动双向工作；
  - 所有图片渲染宽高比与原始宽高比一致（误差来自 1px 边框取整）；
  - 模板切换 Metro → Photo Journal 即时更新，图片比例保持；
  - 手机端无横向溢出，工具栏可横向滚动，公开预览标签页无工具栏。

## 尚未完成 / 后续阶段

1. 把公开站模板组件/CSS 抽成共享 `@northframe/article-view`，彻底消除后台预览模板
   壳与公开站组件之间的重复；当前已完成同管线 Markdown、同 `nf-prose-preview` 样式、
   同公开断点与模板 DOM class 对齐。
2. Editor Lab（草稿工作台）迁移：IndexedDB 恢复、草稿服务器冲突、目录/大纲等仍由
   旧 Vditor 工作台承担；待新编辑器稳定后迁移并删除 `markdown-editor.tsx` /
   `article-ir-templates.css` 等遗留包装。
3. 源码模式语法高亮、块拖拽排序、多块选择、独立发版流水线与 npm 构建产物。
4. 完整回归：草稿/已发布文章保存、修订、全屏、移动端真机中文输入、图片上传到
   `/media`、旧文章 Markdown 语料往返保真；完成后合入 `dev`，确认无误再由所有者
   确认合并 `main`。

## 配置/兼容性注意

- 新编辑器包当前以 monorepo workspace 源导出（`"private": true`），未来拆分独立仓库
  时保留相同 exports 即可；`package-lock.json` 已加入 workspace 链接。
- 任何宿主接入都必须继续对不受信任的 Markdown/HTML 做消毒；编辑器不替代宿主的
  HTML sanitize/CSP/上传鉴权。
- `AGENTS.md` 中“Vditor 为唯一编辑器内核”的约束需要在合并 `dev` 前更新为
  “Northframe Editor 为唯一编辑器内核”，避免长期双编辑器并存。
