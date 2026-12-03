'use client'

import { useEffect, useState } from 'react'

export function ViewCounter({ slug }: { slug: string }) {
  const [views, setViews] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    async function recordView() {
      try {
        const response = await fetch(`/api/v1/views/${encodeURIComponent(slug)}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
            'x-northframe-client': 'public',
          },
          body: '{}',
          signal: controller.signal,
        })
        if (!response.ok) return
        const data: unknown = await response.json()
        if (
          typeof data === 'object' && data !== null &&
          'views' in data && typeof data.views === 'number' && Number.isSafeInteger(data.views)
        ) {
          if (active) setViews(data.views)
        }
      } catch {
        // Statistics are optional and must never block article reading.
      }
    }

    void recordView()
    return () => {
      active = false
      controller.abort()
    }
  }, [slug])

  return <span>{views === null ? '—' : views.toLocaleString('zh-CN')} 次阅读</span>
}
