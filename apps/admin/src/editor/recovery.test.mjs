import assert from 'node:assert/strict'
import test from 'node:test'
import { isRecoveryRecord, recoveryId } from './recovery.ts'

const target = { kind: 'draft', slug: 'hello-world' }

test('valid browser recovery records are accepted per document', () => {
  const record = {
    id: 'draft:hello-world',
    schemaVersion: 2,
    kind: 'draft',
    slug: 'hello-world',
    content: '',
    updatedAt: Date.now(),
    baseDigest: 'abc123',
  }

  assert.equal(recoveryId(target), 'draft:hello-world')
  assert.equal(recoveryId({ kind: 'post', slug: 'hello-world' }), 'post:hello-world')
  assert.equal(isRecoveryRecord(record), true)
  assert.equal(isRecoveryRecord({ ...record, content: '# 中文恢复文本', baseDigest: null }), true)
  assert.equal(isRecoveryRecord({ ...record, kind: 'post', id: 'post:hello-world', slug: 'hello-world' }), true)
})

test('malformed, mismatched or legacy recovery records are rejected', () => {
  const record = {
    id: 'draft:hello-world',
    schemaVersion: 2,
    kind: 'draft',
    slug: 'hello-world',
    content: '',
    updatedAt: 1,
    baseDigest: null,
  }

  assert.equal(isRecoveryRecord(null), false)
  assert.equal(isRecoveryRecord('markdown'), false)
  assert.equal(isRecoveryRecord({ ...record, schemaVersion: 1 }), false)
  assert.equal(isRecoveryRecord({ ...record, id: 'markdown' }), false)
  assert.equal(isRecoveryRecord({ ...record, id: 'post:hello-world' }), false)
  assert.equal(isRecoveryRecord({ ...record, kind: 'other' }), false)
  assert.equal(isRecoveryRecord({ ...record, slug: 'Hello_World' }), false)
  assert.equal(isRecoveryRecord({ ...record, content: null }), false)
  assert.equal(isRecoveryRecord({ ...record, updatedAt: Number.NaN }), false)
  assert.equal(isRecoveryRecord({ ...record, updatedAt: 0 }), false)
  assert.equal(isRecoveryRecord({ ...record, baseDigest: 42 }), false)
})
