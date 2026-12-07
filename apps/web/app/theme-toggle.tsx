'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

type Theme = 'light' | 'dark' | 'system'

type ThemeTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('system')
  const transitionId = useRef(0)

  useEffect(() => {
    const stored = localStorage.getItem('nf-theme')
    if (stored === 'light' || stored === 'dark') setTheme(stored)
  }, [])

  function applyTheme(next: Theme) {
    if (next === 'system') {
      localStorage.removeItem('nf-theme')
      delete document.documentElement.dataset.theme
    } else {
      localStorage.setItem('nf-theme', next)
      document.documentElement.dataset.theme = next
    }
  }

  function cycleTheme() {
    const next: Theme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system'
    const commit = () => {
      flushSync(() => setTheme(next))
      applyTheme(next)
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as ThemeTransitionDocument
    if (!doc.startViewTransition || reducedMotion) {
      commit()
      return
    }
    const root = document.documentElement
    root.classList.add('is-theme-switching')
    const id = transitionId.current + 1
    transitionId.current = id
    try {
      const transition = doc.startViewTransition(commit)
      void transition.finished.catch(() => undefined).finally(() => {
        if (transitionId.current === id) root.classList.remove('is-theme-switching')
      })
    } catch {
      root.classList.remove('is-theme-switching')
      commit()
    }
  }

  const label = theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色'

  return (
    <button className="theme-toggle" type="button" onClick={cycleTheme} aria-label={`主题：${label}，点击切换`}>
      <span className="theme-square" aria-hidden="true" />
      <span className="theme-label" key={theme}>{label}</span>
    </button>
  )
}
