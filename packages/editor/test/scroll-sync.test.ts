import assert from 'node:assert/strict'
import test from 'node:test'
import {
  lineToPreviewTop,
  lineToSourceScrollFromLayout,
  lineToSourceScrollTop,
  previewScrollToSourceLine,
  previewScrollToSourceTop,
  sourceScrollToLine,
  sourceScrollToLineFromLayout,
  sourceScrollToPreviewTop,
  type PreviewAnchor,
} from '../src/scroll-sync'

const source = { lineHeight: 20, lineCount: 21 }

// Preview has 100px of template header chrome; content blocks start at y=100.
const anchors: PreviewAnchor[] = [
  { id: 'a', startLine: 1, endLine: 3, top: 100, height: 120 },
  { id: 'b', startLine: 5, endLine: 11, top: 260, height: 480 },
  { id: 'c', startLine: 13, endLine: 20, top: 820, height: 400 },
]
const previewMax = 1400

function near(actual: number, expected: number, tolerance = 1) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be near ${expected}`)
}

test('maps source scroll position to fractional lines', () => {
  assert.equal(sourceScrollToLine(0, source), 1)
  assert.equal(sourceScrollToLine(100, source), 6)
  assert.equal(sourceScrollToLine(800, source), 21)
  assert.equal(lineToSourceScrollTop(6, source), 100)
  assert.equal(lineToSourceScrollTop(6, source, 40), 40)
})

test('source to preview aligns blocks with the preview viewport top', () => {
  // Template header chrome stays visible at line 1.
  assert.equal(sourceScrollToPreviewTop(0, source, anchors, previewMax), 0)
  // Line 3 is half-way through block A's 1..5 line span.
  near(sourceScrollToPreviewTop(40, source, anchors, previewMax), 160)
  // Line 5 starts block B at its content-relative top (including header chrome).
  near(sourceScrollToPreviewTop(80, source, anchors, previewMax), 260)
  // Line 21 is near the end of block C.
  near(sourceScrollToPreviewTop(400, source, anchors, previewMax), 1175.56)
  assert.equal(sourceScrollToPreviewTop(0, source, [], previewMax), 0)
})

test('source to preview round-trips through preview to source', () => {
  for (const scrollTop of [0, 10, 20, 40, 60, 80, 120, 200, 260, 300, 400]) {
    const previewTop = sourceScrollToPreviewTop(scrollTop, source, anchors, previewMax)
    near(previewScrollToSourceTop(previewTop, source, anchors, previewMax), scrollTop, 1.01)
  }
})

test('preview to source inverts block anchors and handles header/gap regions', () => {
  assert.equal(previewScrollToSourceTop(0, source, anchors, previewMax), 0)
  assert.equal(previewScrollToSourceTop(80, source, anchors, previewMax), 0)
  assert.equal(previewScrollToSourceTop(100, source, anchors, previewMax), 0)
  near(previewScrollToSourceTop(160, source, anchors, previewMax), 40)
  near(previewScrollToSourceTop(340, source, anchors, previewMax), 106.67)
  // The gap between block A's bottom (220) and block B's top (260) holds at B's line.
  near(previewScrollToSourceTop(240, source, anchors, previewMax), 80)
  // The last block's bottom and the trailing preview space interpolate toward the end.
  near(previewScrollToSourceTop(1220, source, anchors, previewMax), 400)
  near(previewScrollToSourceTop(1400, source, anchors, previewMax), 400)
  assert.equal(previewScrollToSourceTop(500, source, [], previewMax), 0)
})

test('soft-wrapped source lines map through measured visual line heights', () => {
  const wrappedLines = [
    { top: 12, height: 44 },
    { top: 56, height: 22 },
    { top: 78, height: 66 },
  ]
  near(sourceScrollToLineFromLayout(0, wrappedLines), 1, 0.01)
  near(sourceScrollToLineFromLayout(34, wrappedLines), 1.5, 0.01)
  near(sourceScrollToLineFromLayout(56, wrappedLines), 2, 0.01)
  near(sourceScrollToLineFromLayout(67, wrappedLines), 2.5, 0.01)
  near(lineToSourceScrollFromLayout(1.5, wrappedLines), 34, 0.01)
  near(lineToSourceScrollFromLayout(2, wrappedLines), 56, 0.01)
  near(lineToSourceScrollFromLayout(2.5, wrappedLines), 67, 0.01)
  assert.equal(lineToSourceScrollFromLayout(3.5, wrappedLines), 78)
  assert.equal(lineToSourceScrollFromLayout(2.5, wrappedLines, 60), 60)
  assert.equal(lineToSourceScrollFromLayout(1, []), 0)
})

test('layout-aware fractional lines feed the preview anchor mapping', () => {
  const wrappedLines = [{ top: 12, height: 44 }, { top: 56, height: 22 }, { top: 78, height: 66 }]
  const line = sourceScrollToLineFromLayout(34, wrappedLines)
  near(lineToPreviewTop(line, wrappedLines.length, anchors, previewMax), 115, 0.01)
  const reverse = previewScrollToSourceLine(160, wrappedLines.length, anchors, previewMax)
  near(reverse, 3, 0.01)
  near(lineToSourceScrollFromLayout(reverse, wrappedLines), 78, 0.01)
})
