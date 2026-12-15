import assert from 'node:assert/strict'
import test from 'node:test'
import { publicPostUrl } from './public-url.ts'

test('public article links always use the public origin, never the admin origin', () => {
  assert.equal(
    publicPostUrl('https://northframe.polaristation.fun', 'demo-post'),
    'https://northframe.polaristation.fun/post/demo-post/',
  )
  assert.equal(
    publicPostUrl('https://blog.example.com/', 'sample'),
    'https://blog.example.com/post/sample/',
  )
  assert.equal(publicPostUrl(null, 'sample'), null)
  assert.equal(publicPostUrl('', 'sample'), null)
  assert.equal(publicPostUrl('javascript:alert(1)', 'sample'), null)
  assert.equal(publicPostUrl('not a url', 'sample'), null)
})
