import type { DynamicBackgroundSettings } from '@northframe/content/site'

export type DynamicBackgroundPresetId = DynamicBackgroundSettings['preset']
export type DynamicBackgroundPalette = DynamicBackgroundSettings['palette']

export interface DynamicBackgroundMountOptions {
  palette: DynamicBackgroundPalette
  reducedMotion: boolean
}

export interface DynamicBackgroundEngine {
  /** Fade the scene into the page background with the preset's pixel dissolve. */
  pixelFadeOut?(): Promise<void>
  /** Stop an in-progress pixel fade and restore the live scene. */
  cancelPixelFadeOut?(): void
  destroy(): void
}

export type DynamicBackgroundMount = (
  container: HTMLElement,
  options: DynamicBackgroundMountOptions,
) => DynamicBackgroundEngine

/**
 * Built-in dynamic background registry. Add a new preset id to the content
 * schema enum and register its lazy loader here; the public toggle/button and
 * settings flow stay unchanged.
 */
const PRESETS: Record<DynamicBackgroundPresetId, () => Promise<DynamicBackgroundMount>> = {
  'pixel-macintosh': async () => {
    const module = await import('./pixel-macintosh.js')
    return (container, options) => module.createPixelMacintoshBackground(container, options)
  },
}

export function loadDynamicBackgroundPreset(preset: DynamicBackgroundPresetId) {
  return PRESETS[preset]()
}
