'use client'

import { useEffect, useRef, useState } from 'react'
import type { DynamicBackgroundSettings } from '@northframe/content/site'
import {
  DYNAMIC_BACKGROUND_QUERY,
  DYNAMIC_BACKGROUND_STORAGE_KEY,
  dynamicBackgroundAriaLabel,
  isDynamicBackgroundEligible,
  resolveDynamicBackgroundPreference,
} from '../lib/dynamic-background'
import {
  loadDynamicBackgroundPreset,
  type DynamicBackgroundEngine,
} from './dynamic-background/presets'

type PowerEffect = 'boot' | 'shutdown' | null

const BOOT_EFFECT_MS = 560
const SHUTDOWN_EFFECT_MS = 480

/**
 * 22×22 pixel-art compact Macintosh (44×44 CSS px, 2px cells) used as the
 * default background toggle. Shape shading lives in CSS classes so the case
 * follows light/dark theme; the CRT overlay shows ^_^ when powered on.
 */
function MacintoshToggleIcon() {
  return (
    <svg
      className="nf-dynbg-mac"
      viewBox="0 0 22 22"
      width="44"
      height="44"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {/* feet */}
      <rect className="mac-outline" x="5" y="20" width="2" height="1" />
      <rect className="mac-outline" x="15" y="20" width="2" height="1" />
      {/* case outline */}
      <rect className="mac-outline" x="4" y="2" width="14" height="1" />
      <rect className="mac-outline" x="3" y="3" width="16" height="1" />
      <rect className="mac-outline" x="2" y="4" width="18" height="14" />
      <rect className="mac-outline" x="3" y="18" width="16" height="1" />
      <rect className="mac-outline" x="4" y="19" width="14" height="1" />
      {/* case body */}
      <rect className="mac-body" x="4" y="3" width="14" height="1" />
      <rect className="mac-body" x="3" y="4" width="16" height="14" />
      <rect className="mac-body" x="4" y="18" width="14" height="1" />
      <rect className="mac-hi" x="3" y="4" width="16" height="1" />
      <rect className="mac-lo" x="3" y="17" width="16" height="1" />
      {/* screen recess, bezel and unlit screen */}
      <rect className="mac-outline" x="4" y="5" width="14" height="9" />
      <rect className="mac-bezel" x="5" y="6" width="12" height="7" />
      <rect className="mac-screen" x="6" y="7" width="10" height="5" />
      <rect className="mac-glare" x="7" y="7" width="2" height="1" />
      <rect className="mac-glare" x="7" y="8" width="1" height="1" />
      {/* powered CRT overlay with ^_^ face */}
      <g className="mac-crt">
        <rect className="mac-crt-screen" x="6" y="7" width="10" height="5" />
        <g className="mac-eyes">
          <rect className="mac-crt-ink" x="8" y="8" width="1" height="1" />
          <rect className="mac-crt-ink" x="7" y="9" width="1" height="1" />
          <rect className="mac-crt-ink" x="9" y="9" width="1" height="1" />
          <rect className="mac-crt-ink" x="13" y="8" width="1" height="1" />
          <rect className="mac-crt-ink" x="12" y="9" width="1" height="1" />
          <rect className="mac-crt-ink" x="14" y="9" width="1" height="1" />
        </g>
        <rect className="mac-crt-ink" x="9" y="11" width="4" height="1" />
      </g>
      {/* floppy slot (with lower shade) and power LED, clear of the bezel */}
      <rect className="mac-outline" x="4" y="15" width="7" height="1" />
      <rect className="mac-lo" x="4" y="16" width="7" height="1" />
      <rect className="mac-led" x="14" y="15" width="1" height="1" />
    </svg>
  )
}

export function DynamicBackground({ settings }: { settings: DynamicBackgroundSettings }) {
  const [eligible, setEligible] = useState(false)
  const [preferredOn, setPreferredOn] = useState(false)
  const [powerEffect, setPowerEffect] = useState<PowerEffect>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const effectTimer = useRef<number | null>(null)
  const active = settings.enabled && eligible && preferredOn
  const lit = active || powerEffect === 'shutdown'

  useEffect(() => {
    if (!settings.enabled) return
    const query = window.matchMedia(DYNAMIC_BACKGROUND_QUERY)
    const sync = () => setEligible(query.matches && isDynamicBackgroundEligible(window.innerWidth))
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [settings.enabled])

  useEffect(() => {
    if (!settings.enabled) return
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(DYNAMIC_BACKGROUND_STORAGE_KEY)
    } catch {
      // Storage can be disabled (private mode); fall back to the site default.
    }
    setPreferredOn(resolveDynamicBackgroundPreference(stored, settings.defaultOn))
  }, [settings.enabled, settings.defaultOn])

  useEffect(() => {
    const root = document.documentElement
    if (active) root.dataset.dynamicBg = 'on'
    else delete root.dataset.dynamicBg
    return () => {
      delete root.dataset.dynamicBg
    }
  }, [active])

  useEffect(() => {
    if (!active) return
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let engine: DynamicBackgroundEngine | null = null
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    void loadDynamicBackgroundPreset(settings.preset)
      .then((mount) => {
        if (cancelled) return
        engine = mount(container, { palette: settings.palette, reducedMotion })
      })
      .catch(() => {
        // The background is an optional enhancement; a chunk/network failure
        // must never break reading or navigation.
      })
    return () => {
      cancelled = true
      engine?.destroy()
      engine = null
      container.replaceChildren()
    }
  }, [active, settings.preset, settings.palette])

  useEffect(() => () => {
    if (effectTimer.current !== null) window.clearTimeout(effectTimer.current)
  }, [])

  if (!settings.enabled) return null

  const label = settings.toggle.label
  const ariaLabel = dynamicBackgroundAriaLabel(label, active)
  const isMacintosh = settings.toggle.variant === 'macintosh'

  function toggle() {
    if (!eligible) return
    const next = !preferredOn
    setPreferredOn(next)
    try {
      window.localStorage.setItem(DYNAMIC_BACKGROUND_STORAGE_KEY, next ? 'on' : 'off')
    } catch {
      // Ignore storage failures; the toggle still works for this page view.
    }
    setPowerEffect(next ? 'boot' : 'shutdown')
    if (effectTimer.current !== null) window.clearTimeout(effectTimer.current)
    effectTimer.current = window.setTimeout(() => {
      effectTimer.current = null
      setPowerEffect(null)
    }, next ? BOOT_EFFECT_MS : SHUTDOWN_EFFECT_MS)
  }

  return (
    <>
      {active ? <div ref={containerRef} className="nf-dynbg" aria-hidden="true" /> : null}
      <button
        type="button"
        className="nf-dynbg-toggle"
        data-variant={settings.toggle.variant}
        data-lit={lit ? 'true' : 'false'}
        data-effect={powerEffect ?? undefined}
        aria-pressed={active}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={toggle}
      >
        {isMacintosh ? (
          <MacintoshToggleIcon />
        ) : (
          <>
            <span className="nf-dynbg-toggle-led" aria-hidden="true" />
            <span className="nf-dynbg-toggle-copy">
              <span className="nf-dynbg-toggle-label">{label}</span>
              <span className="nf-dynbg-toggle-state" aria-hidden="true">{active ? 'ON' : 'OFF'}</span>
            </span>
          </>
        )}
      </button>
    </>
  )
}
