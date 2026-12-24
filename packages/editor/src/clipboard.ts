/**
 * Minimal structural view of a clipboard/drag DataTransfer so the extraction
 * can be unit-tested without a DOM. Browsers populate `items` for pasted
 * screenshots/files more reliably than `files` in some environments, while
 * drag-and-drop only exposes `files`.
 */
export interface ImageTransferItemLike {
  kind?: string
  type?: string
  getAsFile?: () => File | null
}

export interface ImageTransferLike {
  files?: ArrayLike<File> | null
  items?: ArrayLike<ImageTransferItemLike> | null
}

export function imageFilesFromTransfer(transfer: ImageTransferLike | null | undefined): File[] {
  if (!transfer) return []
  const fromItems: File[] = []
  const items = transfer.items
  if (items) {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]
      if (!item || item.kind !== 'file' || typeof item.type !== 'string' || !item.type.startsWith('image/')) continue
      const file = item.getAsFile?.()
      if (file && file.type.startsWith('image/')) fromItems.push(file)
    }
  }
  if (fromItems.length > 0) return fromItems
  const files = transfer.files
  if (!files) return []
  return Array.from(files).filter((file) => file.type.startsWith('image/'))
}
