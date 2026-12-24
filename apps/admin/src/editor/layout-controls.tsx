import type { LayoutPreference, ResolvedLayout } from './editor-layout'
import './layout-controls.css'

/**
 * Explicit Auto/Manual switch with a manual editor-style selector. Shared by
 * the published-article editor and server-draft editing in the unified
 * article editor, so both persist the same `nf-editor-layout` preference.
 */
export function EditorLayoutControl({
  preference,
  resolvedLayout,
  mobile = false,
  onChange,
  className = '',
}: {
  preference: LayoutPreference
  resolvedLayout: ResolvedLayout
  mobile?: boolean
  onChange: (preference: LayoutPreference) => void
  className?: string
}) {
  const manual = preference !== 'auto'
  const effective = manual ? preference : resolvedLayout
  return (
    <div className={`editor-layout-control ${className}`.trim()} role="group" aria-label="编辑器布局模式">
      <div className="layout-mode-switch" role="group" aria-label="自动或手动布局">
        <button
          type="button"
          aria-pressed={!manual}
          onClick={() => { if (manual) onChange('auto') }}
        >
          自动
        </button>
        <button
          type="button"
          aria-pressed={manual}
          onClick={() => { if (!manual) onChange(resolvedLayout) }}
        >
          手动
        </button>
      </div>
      <label className="layout-style-select">
        <span>样式</span>
        <select
          aria-label="手动布局样式"
          value={effective}
          disabled={!manual}
          onChange={(event) => onChange(event.target.value as 'single' | 'split')}
        >
          <option value="single">即时渲染</option>
          <option value="split" disabled={mobile}>双栏（源码 + 预览）</option>
        </select>
      </label>
    </div>
  )
}
