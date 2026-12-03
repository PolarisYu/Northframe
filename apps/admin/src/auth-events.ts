const channel = typeof BroadcastChannel === 'undefined'
  ? null
  : new BroadcastChannel('northframe-admin-auth')

export function notifyAuthenticationChanged() {
  channel?.postMessage({ type: 'changed' })
}

export function onAuthenticationChanged(listener: () => void) {
  if (!channel) return () => undefined
  const handler = () => listener()
  channel.addEventListener('message', handler)
  return () => channel.removeEventListener('message', handler)
}
