/*
 * Optional host-managed notification sounds for the Northframe admin console.
 *
 * Public builds are silent and bundle no audio assets. To enable sounds on
 * your own deployment, copy this file to `/admin-config.js`, edit the URLs,
 * and load it from your admin `index.html` before the app bundle:
 *
 *   <script src="/admin-config.js"></script>
 *
 * Sound files must be same-origin (admin CSP `media-src 'self' data: blob:`).
 * Each tone may be a string or an array (one is picked at random).
 * Optional named events (`events.login`, `events.logout`, ...) override the
 * toast tone sound for matching notifications and otherwise fall back to it.
 */
window.__NORTHFRAME_ADMIN_CONFIG__ = {
  toastSounds: {
    enabled: true,
    volume: 0.7,
    success: ['/sounds/notification-success.wav'],
    error: ['/sounds/notification-error.wav'],
    info: ['/sounds/notification-info.wav'],
    warning: ['/sounds/notification-warning.wav'],
    events: {
      login: ['/sounds/notification-login.wav'],
      logout: ['/sounds/notification-logout.wav'],
    },
  },
}
