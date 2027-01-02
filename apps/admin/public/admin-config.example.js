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
  // Optional demo-mode access notice shown on the login screen and console
  // (configure only on your own demo deployment; never commit real secrets).
  demo: {
    enabled: true,
    title: 'Northframe Demo 演示后台',
    notice: '这是公开的演示环境。请使用下方账号体验后台；发布、设置、账户安全等操作已受限。',
    username: 'demo',
    password: 'replace-with-demo-password',
    limitations: [
      '可浏览全部后台视图并编辑 demo- 前缀草稿',
      '已禁用发布/回滚、站点设置、媒体上传、备份、账户安全与评论审核',
      '请勿填写真实内容或真实凭据',
    ],
  },
}
