export interface PixelMacintoshOptions {
  palette?: 'grey' | 'blue' | 'mint' | 'rose'
  reducedMotion?: boolean
}

export interface PixelMacintoshHandle {
  /** Left-to-right pixel dissolve to the page background; resolves when done. */
  pixelFadeOut(): Promise<void>
  /** Stop an in-progress pixel fade and restore the live scene. */
  cancelPixelFadeOut(): void
  destroy(): void
}

export function createPixelMacintoshBackground(
  container: HTMLElement,
  options?: PixelMacintoshOptions,
): PixelMacintoshHandle
