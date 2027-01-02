import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.window = {
  __NORTHFRAME_ADMIN_CONFIG__: {
    demo: {
      enabled: true,
      title: 'Demo Console',
      username: 'demo',
      password: 'demo-password',
      limitations: ['drafts only', 'no publish'],
    },
  },
}

const { readAdminDemoConfig, readAdminRuntimeConfig } = await import('./runtime-config.ts')

test('reads optional demo runtime config and prefills/notices data', () => {
  const runtime = readAdminRuntimeConfig()
  assert.equal(runtime.demo?.username, 'demo')
  const demo = readAdminDemoConfig()
  assert.equal(demo?.password, 'demo-password')
  assert.deepEqual(demo?.limitations, ['drafts only', 'no publish'])
})

test('hides demo config when disabled or absent', () => {
  globalThis.window = { __NORTHFRAME_ADMIN_CONFIG__: { demo: { enabled: false, username: 'demo' } } }
  assert.equal(readAdminDemoConfig(), null)
  globalThis.window = {}
  assert.deepEqual(readAdminRuntimeConfig(), {})
  globalThis.window = { __NORTHFRAME_ADMIN_CONFIG__: null }
  assert.equal(readAdminDemoConfig(), null)
})
