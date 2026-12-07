'use client'

import { useEffect, useMemo, useState } from 'react'

export function TimestampTool() {
  const [value, setValue] = useState('')
  const [enhanced, setEnhanced] = useState(false)

  useEffect(() => {
    // Only replay the result reveal after the client has mounted.
    setEnhanced(true)
  }, [])

  const result = useMemo(() => {
    if (!value.trim()) return null
    if (!/^-?\d{1,16}$/.test(value.trim())) return { error: '请输入整数 Unix 时间戳（支持秒或毫秒）。' }
    const numeric = Number(value)
    if (!Number.isSafeInteger(numeric)) return { error: '数值超出安全整数范围。' }
    const milliseconds = Math.abs(numeric) < 100_000_000_000 ? numeric * 1000 : numeric
    const date = new Date(milliseconds)
    if (Number.isNaN(date.getTime())) return { error: '无法转换为有效日期。' }
    return { date }
  }, [value])
  const resultKey = !result ? 'empty' : 'error' in result ? `error:${result.error}` : `date:${result.date.toISOString()}`

  return (
    <section className="tool-panel">
      <p className="eyebrow">LOCAL UTILITY / 001</p>
      <h2>Unix 时间戳转换</h2>
      <label htmlFor="timestamp-input">Unix 秒或毫秒</label>
      <input
        id="timestamp-input"
        inputMode="numeric"
        value={value}
        onChange={(event) => setValue(event.target.value.slice(0, 32))}
        placeholder="例如 1767225600"
      />
      <div
        className={`tool-output${enhanced ? ' is-enhanced' : ''}${result && 'error' in result ? ' is-error' : ''}`}
        aria-live="polite"
      >
        <div className="tool-output-value" key={resultKey}>
          {!result ? '等待输入' : 'error' in result ? result.error : (
            <>
              <div>本地：{result.date.toLocaleString('zh-CN')}</div>
              <div>UTC：{result.date.toISOString()}</div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
