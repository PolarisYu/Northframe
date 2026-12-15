import { useEffect, useState } from 'react'

type Theme = 'system' | 'light' | 'dark'

function storedTheme(): Theme {
  const value = localStorage.getItem('nf-theme')
  return value === 'light' || value === 'dark' ? value : 'system'
}

function preferredTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyTheme(theme: Theme) {
  if (theme === 'system') {
    localStorage.removeItem('nf-theme')
    delete document.documentElement.dataset.theme
  } else {
    localStorage.setItem('nf-theme', theme)
    document.documentElement.dataset.theme = theme
  }
  window.dispatchEvent(new CustomEvent('nf-theme-change'))
}

export function ConsoleThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => storedTheme())

  useEffect(() => {
    const initial = storedTheme()
    if (initial !== 'system') document.documentElement.dataset.theme = initial
    const sync = () => setTheme(storedTheme())
    window.addEventListener('nf-theme-change', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('nf-theme-change', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  function cycle() {
    const next: Theme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system'
    setTheme(next)
    applyTheme(next)
  }

  const label = theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色'
  const applied = theme === 'system' ? preferredTheme() : theme

  return (
    <button
      type="button"
      className="console-theme-toggle"
      onClick={cycle}
      title={`切换主题（当前：${label}）`}
      aria-label={`主题：${label}，点击切换`}
    >
      <span className="console-theme-icon" data-theme={applied} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
