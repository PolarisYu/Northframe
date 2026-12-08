import React, { type ComponentProps } from 'react'
import { all as highlightLanguages } from 'lowlight'
import { Markdown as BaseMarkdown } from './markdown'

/** Public/private rendering keeps the full 192-grammar registry at build time. */
export function Markdown(props: ComponentProps<typeof BaseMarkdown>) {
  return <BaseMarkdown {...props} highlightLanguages={highlightLanguages} />
}
