'use client'

import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark' | 'system'

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('system')

  useEffect(() => {
    const stored = localStorage.getItem('nf-theme')
    if (stored === 'light' || stored === 'dark') setTheme(stored)
  }, [])

  function cycleTheme() {
    const next: Theme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system'
    setTheme(next)
    if (next === 'system') {
      localStorage.removeItem('nf-theme')
      delete document.documentElement.dataset.theme
    } else {
      localStorage.setItem('nf-theme', next)
      document.documentElement.dataset.theme = next
    }
  }

  const label = theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色'

  return (
    <button className="theme-toggle" type="button" onClick={cycleTheme} aria-label={`主题：${label}，点击切换`}>
      <span className="theme-square" aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
