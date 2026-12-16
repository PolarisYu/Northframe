import type { TemplateId } from '../../lib/design'
import { demoPhotos, illustrationPhotos, travelPhotos } from './fixtures'
import { PhotoGallery } from './photo-gallery'

export function TemplateRenderer({ template }: { template: TemplateId }) {
  switch (template) {
    case 'metro-technical':
      return <MetroTechnical />
    case 'editorial-serif':
      return <EditorialSerif />
    case 'swiss-research':
      return <SwissResearch />
    case 'photo-journal':
      return <PhotoJournal />
    case 'project-log':
      return <ProjectLog />
  }
}

function DemoHeader({ index, label, title, summary }: { index: string; label: string; title: string; summary: string }) {
  return (
    <header className="demo-content-header">
      <p className="eyebrow">{index} / {label}</p>
      <h2>{title}</h2>
      <p>{summary}</p>
      <div className="demo-byline"><span>Polaris</span><span>2026/12/03</span><span>12 MIN READ</span></div>
    </header>
  )
}

function MetroTechnical() {
  return (
    <article className="demo-article shell">
      <DemoHeader index="A-17" label="ENGINEERING NOTE" title="从信号完整性到可维护的整机设计" summary="用一个虚构的硬件项目，检查技术长文、规格表、代码与工程提示的完整排版。" />
      <div className="demo-reading-grid">
        <aside className="demo-toc">
          <span>CONTENTS</span>
          <a href="#technical-goal">01 设计目标</a>
          <a href="#technical-boundary">02 模块边界</a>
          <a href="#technical-validation">03 验证记录</a>
        </aside>
        <div className="prose">
          <p>技术文章要解决的核心问题，是让读者重建设计决策发生的顺序。把所有信息挤进一个页面解决不了这件事。每个模块都应该拥有清楚的输入、输出与验证方法。</p>
          <h2 id="technical-goal">01 / 设计目标</h2>
          <p>原理图只是起点。机械结构、供电、散热、固件与测试流程会在同一个整机里相互约束，因此文档也必须保留这些关系。</p>
          <blockquote><p>好的工程文档不仅记录“怎么做”，还应该说明当时为什么选择这样做。</p></blockquote>
          <h2 id="technical-boundary">02 / 模块边界</h2>
          <pre><code>{`interface PowerBudget {
  rail: '5V' | '12V'
  continuousWatts: number
  peakWatts: number
}

const margin = peakWatts - continuousWatts`}</code></pre>
          <div className="demo-callout"><strong>构建检查</strong><p>代码块保持直角、等宽字体和横向滚动；窄屏不会让整篇文章一起横向溢出。</p></div>
          <h2 id="technical-validation">03 / 验证记录</h2>
          <table><thead><tr><th>测试项目</th><th>目标</th><th>实测</th><th>状态</th></tr></thead><tbody>
            <tr><td>待机功耗</td><td>&lt; 3.0 W</td><td>2.4 W</td><td>通过</td></tr>
            <tr><td>满载温升</td><td>&lt; 35 °C</td><td>31.8 °C</td><td>通过</td></tr>
            <tr><td>连续老化</td><td>72 h</td><td>进行中</td><td>待验证</td></tr>
          </tbody></table>
        </div>
      </div>
    </article>
  )
}

function EditorialSerif() {
  return (
    <article className="editorial-layout shell">
      <DemoHeader index="VOL. 08" label="NOTES ON MAKING" title="把一段时间，认真地留下来" summary="关于记录、缓慢推进，以及为什么有些过程值得比结果多写几页。" />
      <div className="editorial-body">
        <p className="editorial-lead">我们常常以为，完成一个项目之后，最值得保留的是那个闪闪发亮的结果。可是真正再次打开旧文档时，最有用的却往往是那些犹豫、返工与不太体面的失败。</p>
        <p>一个电路板第一次没有点亮，一个软件在第二次重写时才逐渐清晰，或者一张在街角等待很久才出现的照片，这些过程本身就是内容的一部分。</p>
        <h3>慢一点，反而能够看见更多</h3>
        <p>当写作不再只是给项目补上“开发日志”的义务，记录就变成第二次观察。你会重新发现，当时忽略的细节原来影响了后来那么多的决定。</p>
        <blockquote>真正值得保存的，不只是做成了什么，还有它如何一步步成为现在的样子。</blockquote>
        <p>衬线在这里承担节奏提示：这一页适合慢读。宽一些的行距、克制的标题和清楚的段落边界，让长文章保留呼吸。</p>
        <figure className="editorial-figure">
          <img src={demoPhotos[2]?.src} alt={demoPhotos[2]?.alt} loading="lazy" />
          <figcaption>旅途中的一次停留。图片只是叙事的一部分，图注与留白同样重要。</figcaption>
        </figure>
        <p>模板之间共享同一种边界与交互，但文字的性格可以不同。工程文章追求精确，随笔则允许一句话多停留片刻。</p>
      </div>
    </article>
  )
}

function SwissResearch() {
  return (
    <article className="research-layout shell">
      <DemoHeader index="R-03" label="RESEARCH FORMAT" title="电源负载调整率与热模型验证" summary="研究版式示例：章节编号、公式、数据表、边注与宽图共享同一网格。" />
      <section className="research-section">
        <div className="research-section-number">01</div>
        <div className="research-main">
          <h3>测量模型</h3>
          <p>以下数据均为合成示例，用于验证研究文章的排版，不代表实际设备测量结果。</p>
          <div className="research-equation" role="img" aria-label="负载调整率等于空载电压减满载电压，再除以满载电压并乘以百分之百">
            <span>Load regulation =</span>
            <span className="fraction"><span>V<sub>NL</sub> − V<sub>FL</sub></span><span>V<sub>FL</sub></span></span>
            <span>× 100%</span>
          </div>
          <p>公式区域需要同时考虑 MathML 可访问性、窄屏横向滚动和打印输出；接入 KaTeX 后，此处会成为严格渲染的 golden fixture。</p>
        </div>
        <aside className="research-margin"><span>NOTE 01</span><p>正式公式由统一渲染管线生成，不在正文中手写 HTML 模拟。</p></aside>
      </section>
      <section className="research-section">
        <div className="research-section-number">02</div>
        <div className="research-main">
          <h3>测量结果</h3>
          <table className="research-table"><thead><tr><th>负载 / A</th><th>V<sub>NL</sub> / V</th><th>V<sub>FL</sub> / V</th><th>调整率 / %</th></tr></thead><tbody>
            <tr><td>0.5</td><td>12.041</td><td>12.018</td><td>0.191</td></tr>
            <tr><td>1.0</td><td>12.041</td><td>11.997</td><td>0.367</td></tr>
            <tr><td>2.0</td><td>12.041</td><td>11.952</td><td>0.745</td></tr>
          </tbody></table>
        </div>
        <aside className="research-margin"><span>DATASET</span><p>NF-DEMO-PSU-001<br />单位与有效数字在列级对齐。</p></aside>
      </section>
      <section className="research-section">
        <div className="research-section-number">03</div>
        <div className="research-main">
          <h3>图形输出区域</h3>
          <div className="research-diagram" aria-label="Mermaid 图形输出区域示意">
            <div>INPUT</div><span aria-hidden="true">&gt;</span><div>FILTER</div><span aria-hidden="true">&gt;</span><div>OUTPUT</div>
          </div>
          <p className="research-caption">图 3-1 · Mermaid 接入后将在此验证 SVG 清晰度、明暗双版本、源码查看与异常定位。</p>
        </div>
      </section>
    </article>
  )
}

function PhotoJournal() {
  return (
    <article className="photo-layout">
      <div className="shell">
        <DemoHeader index="FRAME SET 04" label="PHOTO JOURNAL" title="画面分组：合成示例与多图集" summary="两组本地合成的 SVG 占位图共享摄影集版式，用于验证比例、图注与浏览状态。" />
      </div>
      <div className="photo-intro shell">
        <p>两组小型合成渐变图不包含第三方插画或真实照片，分别维护自己的浏览状态，用来检查混合比例与多实例布局。</p>
        <div className="photo-exif"><span>21 IMAGES</span><span>2 GROUPS</span><span>MIXED RATIOS</span><span>SYNTHETIC SVG</span></div>
      </div>
      <section className="photo-preview-group shell" aria-labelledby="illustration-preview-title">
        <div className="photo-preview-heading">
          <div><p className="eyebrow">SYNTHETIC / ILLUSTRATIONS</p><h2 id="illustration-preview-title">插画占位示例</h2></div>
          <span>09 IMAGES</span>
        </div>
        <PhotoGallery photos={illustrationPhotos} />
      </section>
      <section className="photo-preview-group shell" aria-labelledby="travel-preview-title">
        <div className="photo-preview-heading">
          <div><p className="eyebrow">SYNTHETIC / TRAVEL SET</p><h2 id="travel-preview-title">旅途占位示例</h2></div>
          <span>12 IMAGES</span>
        </div>
        <PhotoGallery photos={travelPhotos} />
      </section>
      <section className="photo-ending shell">
        <p className="eyebrow">AFTER THE WALK</p>
        <h3>照片之后，文字只补充必要的故事。</h3>
        <p>每组画廊支持按钮、左右方向键、Escape 关闭和触屏点击。图注描述画面里实际可见的内容，不填写未经确认的拍摄参数。</p>
      </section>
    </article>
  )
}

function ProjectLog() {
  return (
    <article className="project-layout shell">
      <DemoHeader index="BUILD 0.7" label="PROJECT DOSSIER" title="Spectrum MK-I：整机原型开发档案" summary="进度、验证、问题与图片对比围绕同一个长期项目组织，避免散落在按时间排序的文章里。" />
      <div className="project-status-grid">
        <div><span>当前阶段</span><strong>系统验证</strong></div>
        <div><span>完成度</span><strong>72%</strong></div>
        <div><span>累计工时</span><strong>418 h</strong></div>
        <div className="project-status-accent"><span>下一里程碑</span><strong>72 h 老化</strong></div>
      </div>
      <div className="project-columns">
        <section className="project-timeline">
          <p className="eyebrow">MILESTONES</p>
          <h3>开发时间线</h3>
          <ol>
            <li className="done"><span>2025.12</span><div><strong>架构冻结</strong><p>明确模拟、数字、电源和结构边界。</p></div></li>
            <li className="done"><span>2026.02</span><div><strong>首轮打样</strong><p>完成 PCB、结构件和基础固件验证。</p></div></li>
            <li className="active"><span>2026.05</span><div><strong>系统联调</strong><p>处理热噪声、EMI 与长时间稳定性。</p></div></li>
            <li><span>2026.06</span><div><strong>完整归档</strong><p>整理原理图、BOM、固件与测试数据。</p></div></li>
          </ol>
        </section>
        <section className="project-issues">
          <p className="eyebrow">OPEN ISSUES</p>
          <h3>待解决问题</h3>
          <div><span>NF-021</span><strong>高负载下模拟底噪偏高</strong><p>正在对比独立供电与共用回流路径。</p></div>
          <div><span>NF-024</span><strong>前面板温升集中</strong><p>需要补充热成像与风道测试。</p></div>
        </section>
      </div>
      <section className="project-comparison">
        <div className="section-heading"><div><p className="eyebrow">DESIGN REVIEW</p><h3>结构方案对比</h3></div></div>
        <div className="comparison-grid">
          {[demoPhotos[1], demoPhotos[0]].map((photo, index) => photo ? (
            <figure key={photo.src}><img src={photo.src} alt={photo.alt} loading="lazy" /><figcaption>{index === 0 ? 'A / 模块分区草案' : 'B / 整合布局草案'}</figcaption></figure>
          ) : null)}
        </div>
      </section>
    </article>
  )
}
