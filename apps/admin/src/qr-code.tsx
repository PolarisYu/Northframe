import { useMemo } from 'react'
import { buildQrMatrix } from './qr'

export function QrCode({
  value,
  label,
  className = '',
}: {
  value: string
  label: string
  className?: string
}) {
  const matrix = useMemo(() => {
    try {
      return buildQrMatrix(value)
    } catch {
      return null
    }
  }, [value])

  if (!matrix) return null
  const quietZone = 4
  const viewSize = matrix.size + quietZone * 2
  let path = ''
  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row]
    if (!line) continue
    for (let col = 0; col < matrix.size; col += 1) {
      if (!line[col]) continue
      path += `M${col + quietZone} ${row + quietZone}h1v1h-1z`
    }
  }

  return (
    <svg
      className={`account-qr-code ${className}`.trim()}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      focusable="false"
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  )
}
