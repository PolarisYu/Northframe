import assert from 'node:assert/strict'
import test from 'node:test'
import {
  lineToSourceScrollTop,
  previewScrollToSourceTop,
  sourceScrollToLine,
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

test('source to preview keeps template header visible at line 1 and interpolates blocks', () => {
  assert.equal(sourceScrollToPreviewTop(0, source, anchors, previewMax), 0)
  // Line 3 is half-way through block A's 1..5 line span.
  near(sourceScrollToPreviewTop(40, source, anchors, previewMax), 60)
  // Line 5 starts block B at its rendered position minus the first-block baseline.
  near(sourceScrollToPreviewTop(80, source, anchors, previewMax), 160)
  // Line 21 is near the end of block C.
  near(sourceScrollToPreviewTop(400, source, anchors, previewMax), 1075.56)
  assert.equal(sourceScrollToPreviewTop(0, source, [], previewMax), 0)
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
