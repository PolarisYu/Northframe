export interface PixelMacintoshOptions {
  palette?: 'grey' | 'blue' | 'mint' | 'rose'
  reducedMotion?: boolean
}

export interface PixelMacintoshHandle {
  destroy(): void
}

export function createPixelMacintoshBackground(
  container: HTMLElement,
  options?: PixelMacintoshOptions,
): PixelMacintoshHandle
