import assert from 'node:assert/strict'
import test from 'node:test'
import { pickToastEventSound, pickToastSound, resolveToastSoundConfig } from './toast-sounds.ts'

test('resolves tone sounds with default fallback and sanitizes URLs', () => {
  const config = resolveToastSoundConfig({
    volume: 2,
    default: '/sounds/default.wav',
    success: ['/sounds/success.wav', 'javascript:alert(1)', '/sounds/success.wav'],
    error: 'https://example.test/error.wav',
    warning: [],
  })
  assert.equal(config.enabled, true)
  assert.equal(config.volume, 1)
  assert.deepEqual(config.sounds.success, ['/sounds/success.wav'])
  assert.deepEqual(config.sounds.info, ['/sounds/default.wav'])
  assert.deepEqual(config.sounds.warning, ['/sounds/default.wav'])
  assert.deepEqual(config.sounds.error, ['https://example.test/error.wav'])
})

test('stays silent without URLs or when explicitly disabled', () => {
  assert.deepEqual(resolveToastSoundConfig(undefined), {
    enabled: false,
    volume: 0.65,
    sounds: { info: [], success: [], warning: [], error: [] },
    events: {},
  })
  const disabled = resolveToastSoundConfig({ enabled: false, success: '/sounds/success.wav' })
  assert.equal(disabled.enabled, false)
  assert.equal(pickToastSound(disabled, 'success'), null)
})

test('picks sounds deterministically and clamps volume', () => {
  const config = resolveToastSoundConfig({
    volume: -1,
    success: ['/sounds/a.wav', '/sounds/b.wav'],
  })
  assert.equal(config.volume, 0)
  assert.equal(pickToastSound(resolveToastSoundConfig({}), 'info'), null)
  assert.equal(pickToastSound(config, 'success', () => 0), '/sounds/a.wav')
  assert.equal(pickToastSound(config, 'success', () => 0.5), '/sounds/b.wav')
  assert.equal(pickToastSound(config, 'success', () => 0.9999), '/sounds/b.wav')
  assert.equal(pickToastSound(config, 'error'), null)
})

test('resolves named event sounds and falls back to the toast tone', () => {
  const config = resolveToastSoundConfig({
    success: '/sounds/success.wav',
    events: {
      Login: '/sounds/login.wav',
      logout: ['/sounds/logout-a.wav', '/sounds/logout-b.wav'],
      'bad key': '/sounds/no.wav',
      javascript: 'javascript:alert(1)',
    },
  })
  assert.equal(config.enabled, true)
  assert.deepEqual(Object.keys(config.events).sort(), ['login', 'logout'])
  assert.deepEqual(config.events.login, ['/sounds/login.wav'])
  assert.equal(pickToastEventSound(config, 'success', 'login'), '/sounds/login.wav')
  assert.equal(pickToastEventSound(config, 'success', 'LOGIN'), '/sounds/login.wav')
  assert.equal(pickToastEventSound(config, 'success', 'logout', () => 0), '/sounds/logout-a.wav')
  assert.equal(pickToastEventSound(config, 'success', 'logout', () => 0.9999), '/sounds/logout-b.wav')
  assert.equal(pickToastEventSound(config, 'success', 'missing'), '/sounds/success.wav')
  assert.equal(pickToastEventSound(config, 'success', undefined), '/sounds/success.wav')
})

test('event-only configurations enable custom sounds and reject unsafe event URLs', () => {
  const config = resolveToastSoundConfig({
    events: {
      login: 'javascript:alert(1)',
      logout: '/sounds/logout.wav',
      'Bad Key': '/sounds/no.wav',
    },
  })
  assert.equal(config.enabled, true)
  assert.deepEqual(config.events, { logout: ['/sounds/logout.wav'] })
  assert.equal(pickToastEventSound(config, 'success', 'login'), null)
  assert.equal(pickToastEventSound(config, 'success', 'logout'), '/sounds/logout.wav')
  const disabled = resolveToastSoundConfig({
    enabled: false,
    success: '/sounds/success.wav',
    events: { login: '/sounds/login.wav' },
  })
  assert.equal(pickToastEventSound(disabled, 'success', 'login'), null)
})
