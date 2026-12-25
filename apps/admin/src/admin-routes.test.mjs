import assert from 'node:assert/strict'
import test from 'node:test'
import { editingHash, isLegacyEditorHash, parseAdminHash } from './admin-routes.ts'

test('published article and draft editor deep links parse into the articles view', () => {
  assert.deepEqual(parseAdminHash('#/posts/hello-world'), {
    view: 'posts',
    target: { kind: 'post', slug: 'hello-world' },
  })
  assert.deepEqual(parseAdminHash('#/drafts/hello-world'), {
    view: 'posts',
    target: { kind: 'draft', slug: 'hello-world' },
  })
  assert.equal(editingHash({ kind: 'post', slug: 'hello-world' }), '/posts/hello-world')
  assert.equal(editingHash({ kind: 'draft', slug: 'hello-world' }), '/drafts/hello-world')
})

test('plain views and unknown hashes fall back predictably', () => {
  assert.deepEqual(parseAdminHash('#/media'), { view: 'media', target: null })
  assert.deepEqual(parseAdminHash('#/account'), { view: 'account', target: null })
  assert.deepEqual(parseAdminHash('#/about'), { view: 'about', target: null })
  assert.deepEqual(parseAdminHash(''), { view: 'overview', target: null })
  assert.deepEqual(parseAdminHash('#/unknown'), { view: 'overview', target: null })
  assert.deepEqual(parseAdminHash('#/posts/Bad_Slug'), { view: 'overview', target: null })
})

test('the removed Editor Lab hash redirects to the articles view', () => {
  assert.equal(isLegacyEditorHash('#/editor'), true)
  assert.deepEqual(parseAdminHash('#/editor'), { view: 'posts', target: null })
  assert.equal(isLegacyEditorHash('#/posts/hello'), false)
})
