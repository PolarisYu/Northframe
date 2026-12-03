import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './design.css'

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
}

export default function DesignLayout({ children }: { children: ReactNode }) {
  return children
}
