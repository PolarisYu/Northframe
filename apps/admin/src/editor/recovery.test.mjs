import assert from 'node:assert/strict'
import test from 'node:test'
import { isRecoveryRecord } from './recovery.ts'

test('valid browser recovery records are accepted', () => {
  const record = {
    id: 'markdown',
    schemaVersion: 1,
    content: '',
    updatedAt: Date.now(),
  }

  assert.equal(isRecoveryRecord(record), true)
  assert.equal(isRecoveryRecord({ ...record, content: '# 中文恢复文本' }), true)
})

test('malformed or future recovery records are rejected', () => {
  assert.equal(isRecoveryRecord(null), false)
  assert.equal(isRecoveryRecord('markdown'), false)
  assert.equal(isRecoveryRecord({ id: 'markdown', schemaVersion: 2, content: '', updatedAt: 1 }), false)
  assert.equal(isRecoveryRecord({ id: 'other', schemaVersion: 1, content: '', updatedAt: 1 }), false)
  assert.equal(isRecoveryRecord({ id: 'markdown', schemaVersion: 1, content: null, updatedAt: 1 }), false)
  assert.equal(isRecoveryRecord({ id: 'markdown', schemaVersion: 1, content: '', updatedAt: Number.NaN }), false)
  assert.equal(isRecoveryRecord({ id: 'markdown', schemaVersion: 1, content: '', updatedAt: 0 }), false)
})
