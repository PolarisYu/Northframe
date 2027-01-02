# VanBlog → Northframe 迁移工具（2026-12-08）

> 状态说明：本文保留 2026-12-08 的迁移工具与 dry-run 记录。生产切换已于
> 2026-12-20 完成；首个正式版 `v0.1.0` 于 2026-12-25 发布，`v0.1.1` 补丁同日发布，
> `v0.1.2` 补丁于 2026-12-31 发布，`v0.1.3` 补丁于 2027-01-02 发布（见 `docs/RELEASE_NOTES.md`
> 与存档的 `docs/RELEASE_NOTES_v0.1.0.md`、`docs/RELEASE_NOTES_v0.1.1.md`、
> `docs/RELEASE_NOTES_v0.1.2.md`）。当前版本与
> 生产状态以 `README.md`、`docs/RELEASE_NOTES.md` 和 `docs/ROADMAP.md` 为准。旧 VanBlog 实例与数据
> 保留为观察期回滚目标。文中“测试部署/待处理”仅指当时的迁移阶段。

这套脚本只读 VanBlog 的公开 API、Markdown 快照和导出的静态图片，不会写入、
重启或修改 VanBlog。生成结果是 Northframe 的 Markdown 文章、媒体映射和 dry-run
报告。

## 文件

- `migrate-vanblog.mjs`：文章转换器
- `import-vanblog-media.mjs`：按映射把导出图片复制到 Northframe 媒体目录
- `slug-map.example.json`：本站使用的 id → slug / 旧路径映射示例
- `README.md`：本说明

仓库内同一份脚本位于 `scripts/migrate-vanblog.mjs` 与
`scripts/import-vanblog-media.mjs`。

## 1. 获取公开文章 JSON

VanBlog 前面通常有反爬层，公开域名可能返回验证页。推荐从 VanBlog 所在主机
本机读取，**只做 GET**：

```sh
curl -sS "http://127.0.0.1:8080/api/public/article?page=1&pageSize=100" > articles.json
```

如果 API 在 Docker 内，也可以从宿主机访问映射端口。不要调用管理端、不要登录、
不要改数据库。

## 2. 准备 slug 映射

`sitemap.xml` 能给出公开 URL，但文章 API 不一定包含自定义路径。示例映射：

```json
{
  "19": { "slug": "19", "oldPath": "/post/19" },
  "11": { "slug": "5x7-dot-matrix", "oldPath": "/post/5x7-dot-matrix" }
}
```

规则：

- 优先保留 VanBlog 的公开 slug。
- 如果旧 slug 含下划线，Northframe 采用通行标准，改成连字符；是否加旧地址
  301 由站点所有者决定。
- 私密文章的旧路径可能包含 emoji 或非 ASCII 字符，需要单独指定合法 slug。
- 本地存在但 API 不返回的 Markdown 会被放进 `unpublished/`，不会自动公开。

## 3. 转换文章

在 Northframe 仓库根目录执行：

```sh
node scripts/migrate-vanblog.mjs \
  --api-json /path/to/articles.json \
  --slug-map /path/to/slug-map.json \
  --source-markdown "/path/to/vanblog-backup" \
  --media-root storage/media \
  --italic-captions \
  --out-public content/public/posts \
  --out-private content/migration/private \
  --out-unpublished content/migration/unpublished \
  --media-csv content/migration/vanblog-media.csv \
  --report content/migration/vanblog-report.json
```

输出：

- `content/public/posts/*.md`：可公开文章
- `content/migration/private/*.md`：原 VanBlog 私密文章，等待设置新密码
- `content/migration/unpublished/*.md`：快照中未公开的本地文章
- `content/migration/vanblog-media.csv`：源图片 → 目标 `/media/vanblog/...`
- `content/migration/vanblog-report.json`：数量、文章特征、限制与警告

转换会处理：

- VanBlog `:::tip{title="..."}` → `:::tip ...`
- 正文 h1/h2 层级调整；Project Log 使用 h2 作为时间线节点
- `<iframe src="...pdf">` → PDF 附件链接
- 连续图片章节 → `:::gallery 章节名`（Photo Journal）
- `/static/img/...` 和博客绝对地址 → `/media/vanblog/...`
- 摘要、标签、分类、日期、置顶、模板
- 媒体文件名安全化，并记录服务器源路径
- 普通正文图片（单行 Markdown 图片）从 `--media-root` 读取真实尺寸，写成带
  `width`/`height` 的 HTML `<img>`，让懒加载前就占好版面高度

`--italic-captions` 是显式可选项，默认关闭：开启后，“图片后紧跟一行斜体”会
转换为 `<figure><img><figcaption>`；关闭时只使用标准 Markdown image title。
不要把它设为通用默认值，因为并非所有作者都用斜体表示图注。

模板映射在脚本顶部的 `PHOTO_JOURNAL_IDS` 和 `PROJECT_LOG_IDS` 中调整。

## 4. 导出和复制图片

从 VanBlog 静态目录导出：

```text
<vanblog-data-dir>/static/img/
```

把导出目录交给复制器：

```sh
node scripts/import-vanblog-media.mjs \
  --report content/migration/vanblog-report.json \
  --export-dir "/path/to/vanblog-static-export/img" \
  --repo-root .
```

它会按报告里的目标文件名复制，并报告缺失文件。PDF 在
`<vanblog-data-dir>/static/doc/`，站点图标在
`<vanblog-data-dir>/static/img/favicon.jpg`，可能需要单独处理。

## 5. 本地验证

```sh
$env:NORTHFRAME_PUBLIC_CONTENT_ROOT='<repo-root>\content\public'
$env:NORTHFRAME_MEDIA_ROOT='<repo-root>\storage\media'
npm run build --workspace @northframe/web
```

然后启动服务并检查：

- 首页文章数量与排序
- 每篇文章图片、PDF、表格、提示块
- Photo Journal 的相册分组
- Project Log 的时间线节点
- 搜索、归档、RSS、sitemap
- 旧 slug 与新 slug 的映射

## 2026-12-08 本次 dry-run

- 公开文章：16 篇
- 原私密文章：1 篇，保存在 `content/migration/private/`，等待设置新密码
- 快照中未公开的本地 Markdown：3 篇，保存在 `content/migration/unpublished/`
- 媒体映射：208 个本地资源（192 WebP、10 PNG、2 SVG、1 JPG、2 PDF、1 站点图标）
- 图片总计约 188 MB，已复制到 `storage/media/vanblog/`
- 摄影集：文章 10 保留“珠海 / 澳门 / 香港”Markdown h2 章节，并各自接一个相册；
  文章 17 使用“东京、富士山、镰仓”章节 + 一个相册
- 开发日志：文章 18 使用 Project Log，仅 21 个 `[DevLog #xx]` 作为 h2 时间线节点，
  编号小结保持 h3/h4
- 其余文章默认 Metro Technical
- 旧下划线 slug 改为连字符；按所有者决定，不增加旧地址 301
- 数学公式由 KaTeX 输出 HTML（可见部分）并附带隐藏 MathML；Web/后台加载 KaTeX
  样式与字体，私密阅读页内联样式并从同源 `/fonts/katex` 读取字体
- 实测文章 19：47 个 KaTeX 公式（行内保持 inline、块级居中）、1 个 Mermaid SVG，
  浏览器无 console 错误
- 已在测试部署切换到 `content/public` 并完成真实发布构建，检查通过：
  首页、摄影模板与 3 个相册、Project Log 与 DevLog 节点、KaTeX 公式、Mermaid 占位、
  私有/未发布隔离、208 个媒体资源全部返回 200

## 已知限制

- 公开页面的 Mermaid 由客户端按需渲染；服务端直出的私有阅读页没有 hydration，
  Mermaid 仍会显示源码。数学公式在两种页面都使用 KaTeX HTML 渲染。
- 原始 HTML 会经过白名单消毒；不支持的标签/属性会被移除。
- VanBlog 的累计浏览量不在公开 API 快照中，因此没有迁移，也不会用估算值
  代替。若所有者之后提供导出或数据库备份，可在服务数据库里补录。
- 私密文章密码无法从加密备份恢复，需要所有者设置新密码。
- 图片不会自动上传到部署环境，复制后仍需同步媒体目录。

## 安全

不要把 `.env`、数据库、备份密钥、管理员 Token、Cookie、密码或访问日志放进
本工具目录。不要在未获所有者批准时替换 VanBlog、修改 DNS 或关停旧服务。
