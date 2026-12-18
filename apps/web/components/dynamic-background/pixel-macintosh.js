import { PIXEL_ICONS } from './pixel-icons.js'

/**
 * Built-in "Pixel Macintosh" dynamic background engine.
 * Mounts a self-contained tilted icon field + animated pixel windows into a
 * container. It never reads page content or binds global keyboard shortcuts.
 */
export function createPixelMacintoshBackground(container, options = {}) {

  // ── Palettes ─────────────────────────────────────────────────────────────
  const PALETTES = {
    grey: {
      label: 'GREY',
      bg: '#cfcfcf',
      icon: '#989898',
      shadow: 'rgba(40, 40, 40, 0.16)',
      tileLight: 'rgba(255, 255, 255, 0.16)',
      tileDark: 'rgba(0, 0, 0, 0.07)',
      ui: '#3c3c3c',
      uiDim: 'rgba(60, 60, 60, 0.62)',
      uiLine: 'rgba(60, 60, 60, 0.24)',
      pill: 'rgba(255, 255, 255, 0.34)',
      activeBg: '#3c3c3c',
      activeFg: '#d6d6d6',
      flash: '#f8f8f5',
    },
    blue: {
      label: 'BLUE',
      bg: '#3f9ff5',
      icon: '#0b6ed0',
      shadow: 'rgba(4, 60, 140, 0.20)',
      tileLight: 'rgba(255, 255, 255, 0.20)',
      tileDark: 'rgba(0, 0, 0, 0.08)',
      ui: '#083a74',
      uiDim: 'rgba(8, 58, 116, 0.66)',
      uiLine: 'rgba(8, 58, 116, 0.28)',
      pill: 'rgba(255, 255, 255, 0.24)',
      activeBg: '#083a74',
      activeFg: '#a9d4ff',
      flash: '#f8f8f5',
    },
    mint: {
      label: 'MINT',
      bg: '#7ad6b0',
      icon: '#17845c',
      shadow: 'rgba(8, 70, 46, 0.18)',
      tileLight: 'rgba(255, 255, 255, 0.22)',
      tileDark: 'rgba(0, 0, 0, 0.07)',
      ui: '#0c4a34',
      uiDim: 'rgba(12, 74, 52, 0.65)',
      uiLine: 'rgba(12, 74, 52, 0.26)',
      pill: 'rgba(255, 255, 255, 0.26)',
      activeBg: '#0c4a34',
      activeFg: '#b9f2d8',
      flash: '#f8f8f5',
    },
    rose: {
      label: 'ROSE',
      bg: '#f3a3bd',
      icon: '#c02a5f',
      shadow: 'rgba(110, 16, 50, 0.18)',
      tileLight: 'rgba(255, 255, 255, 0.24)',
      tileDark: 'rgba(0, 0, 0, 0.07)',
      ui: '#6b1336',
      uiDim: 'rgba(107, 19, 54, 0.64)',
      uiLine: 'rgba(107, 19, 54, 0.26)',
      pill: 'rgba(255, 255, 255, 0.28)',
      activeBg: '#6b1336',
      activeFg: '#ffd0df',
      flash: '#f8f8f5',
    },
  }

  // Dark-theme ink variants. The scene background itself is always replaced
  // with the page's --page colour so the wallpaper blends into the page in
  // both light and dark themes.
  const DARK_PALETTES = {
    grey: {
      bg: '#101010',
      icon: '#73736c',
      shadow: 'rgba(0, 0, 0, 0.55)',
      tileLight: 'rgba(255, 255, 255, 0.12)',
      tileDark: 'rgba(0, 0, 0, 0.32)',
      ui: '#d8d8d2',
      uiDim: 'rgba(216, 216, 210, 0.64)',
      uiLine: 'rgba(216, 216, 210, 0.24)',
      pill: 'rgba(255, 255, 255, 0.08)',
      activeBg: '#d8d8d2',
      activeFg: '#101010',
    },
    blue: {
      bg: '#101010',
      icon: '#4cb5f5',
      shadow: 'rgba(0, 0, 0, 0.55)',
      tileLight: 'rgba(255, 255, 255, 0.16)',
      tileDark: 'rgba(0, 0, 0, 0.32)',
      ui: '#a9d4ff',
      uiDim: 'rgba(169, 212, 255, 0.66)',
      uiLine: 'rgba(169, 212, 255, 0.28)',
      pill: 'rgba(255, 255, 255, 0.08)',
      activeBg: '#a9d4ff',
      activeFg: '#101010',
    },
    mint: {
      bg: '#101010',
      icon: '#6cd7a8',
      shadow: 'rgba(0, 0, 0, 0.55)',
      tileLight: 'rgba(255, 255, 255, 0.16)',
      tileDark: 'rgba(0, 0, 0, 0.32)',
      ui: '#b9f2d8',
      uiDim: 'rgba(185, 242, 216, 0.66)',
      uiLine: 'rgba(185, 242, 216, 0.28)',
      pill: 'rgba(255, 255, 255, 0.08)',
      activeBg: '#b9f2d8',
      activeFg: '#101010',
    },
    rose: {
      bg: '#101010',
      icon: '#ff8ab3',
      shadow: 'rgba(0, 0, 0, 0.55)',
      tileLight: 'rgba(255, 255, 255, 0.18)',
      tileDark: 'rgba(0, 0, 0, 0.32)',
      ui: '#ffd0df',
      uiDim: 'rgba(255, 208, 223, 0.66)',
      uiLine: 'rgba(255, 208, 223, 0.28)',
      pill: 'rgba(255, 255, 255, 0.08)',
      activeBg: '#ffd0df',
      activeFg: '#101010',
    },
  }

  // ── 5×7 bitmap font ──────────────────────────────────────────────────────
  const FONT = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
    6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
    '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
    ',': ['00000', '00000', '00000', '00000', '00110', '00100', '01000'],
    ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
    '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
    '%': ['11000', '11001', '00010', '00100', '01000', '10011', '00011'],
    '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '>': ['10000', '01000', '00100', '00010', '00100', '01000', '10000'],
    '<': ['00001', '00010', '00100', '01000', '00100', '00010', '00001'],
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
    '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
    ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
    '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
    '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  }

  // ── Static icon field definitions (Pixelarticons 24×24 tile grids) ───────
  // Icon bitmaps live in pixel-icons.js (MIT, Pixelarticons by Gerrit Halfmann).
  const ICONS = {}
  for (const [name, rows] of Object.entries(PIXEL_ICONS || {})) {
    const cells = []
    rows.forEach((row, y) => {
      for (let x = 0; x < Math.min(24, row.length); x++) if (row[x] === '#') cells.push([x, y])
    })
    if (cells.length > 0) ICONS[name] = { w: 24, h: 24, cells }
  }

  function textGrid(text) {
    const glyphs = [...String(text).toUpperCase()].map((ch) => FONT[ch] || FONT['?'])
    const cells = []
    glyphs.forEach((glyph, gi) => {
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === '1') cells.push([gi * 6 + col, row])
        }
      }
    })
    return { w: glyphs.length * 6 - 1, h: 7, cells }
  }

  // ── Pages: icon field layout + camera + HUD caption ──────────────────────
  const I = (name, x, y, scale = 1) => ({ type: 'icon', name, x, y, scale })
  const T = (text, x, y, scale = 1) => ({ type: 'text', text, x, y, scale })

  // Denser 9×6 field of Pixelarticons: every icon is 24×24 tiles at the same
  // 7px pitch (168px), spaced 235px×242px with deterministic per-icon jitter
  // so the arrangement feels hand-placed rather than strictly grid-aligned,
  // while keeping enough spacing that background icons never overlap.
  const WALL_ICON_NAMES = [
    'home', 'folder', 'file-text', 'files', 'article', 'pencil', 'clipboard', 'note', 'bookmark',
    'book-open', 'code', 'terminal', 'braces', 'hash', 'window-frame', 'monitor', 'laptop', 'keyboard',
    'mouse', 'cursor-minimal', 'globe', 'cloud', 'wifi', 'cpu', 'database', 'git-branch', 'bug',
    'search', 'settings-2', 'sliders', 'shield', 'lock', 'key', 'link', 'rss', 'message-text',
    'mail', 'send', 'image', 'camera', 'music', 'star', 'heart', 'sparkles', 'zap', 'clock',
    'calendar', 'bell', 'coffee', 'gamepad', 'trash', 'save', 'download', 'upload',
  ]
  const WALL_COLS = 9
  const WALL_ROWS = 6
  const WALL_BASE_X = 128
  const WALL_BASE_Y = 115
  const WALL_STEP_X = 225
  const WALL_STEP_Y = 225
  const WALL_JITTER_X = 18
  const WALL_JITTER_Y = 14

  function wallJitter(a, b) {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return (n - Math.floor(n)) * 2 - 1
  }

  function wallItems(shift = 0, seed = 1) {
    const items = []
    const total = WALL_COLS * WALL_ROWS
    for (let i = 0; i < total; i++) {
      const name = WALL_ICON_NAMES[(i + shift) % WALL_ICON_NAMES.length]
      const col = i % WALL_COLS
      const row = Math.floor(i / WALL_COLS)
      const jx = wallJitter(col + seed * 3.1, row + seed * 5.7) * WALL_JITTER_X
      const jy = wallJitter(col + seed * 7.3, row + seed * 2.9) * WALL_JITTER_Y
      items.push(I(name, Math.round(WALL_BASE_X + col * WALL_STEP_X + jx), Math.round(WALL_BASE_Y + row * WALL_STEP_Y + jy), 1))
    }
    return items
  }

  const PAGES = [
    {
      title: 'DESKTOP',
      code: 'const home = "northframe"',
      camera: { rx: 26, ry: -8, rz: -13, scale: 1.0, x: 0, y: 25, pan: { x: 85, y: 42, period: 28, phase: 0.4 } },
      focus: { x: 1140, y: 710, span: 720 },
      items: wallItems(0, 1),
    },
    {
      title: 'CODE',
      code: 'const build = () => publish()',
      camera: { rx: 32, ry: 10, rz: -19, scale: 1.08, x: -10, y: 10, pan: { x: 50, y: 20, period: 31, phase: 1.8 } },
      focus: { x: 1275, y: 707, span: 1180 },
      items: wallItems(13, 2),
    },
    {
      title: 'WRITE',
      code: 'await write("new post")',
      camera: { rx: 20, ry: -16, rz: -8, scale: 0.98, x: 70, y: 40, pan: { x: 80, y: 38, period: 26, phase: 3.1 } },
      focus: { x: 1140, y: 710, span: 780 },
      items: wallItems(27, 3),
    },
    {
      title: 'PUBLISH',
      code: 'release.publish({ ok: true })',
      camera: { rx: 34, ry: -2, rz: -23, scale: 1.06, x: 40, y: 60, pan: { x: 95, y: 44, period: 33, phase: 4.6 } },
      focus: { x: 1090, y: 700, span: 640 },
      items: wallItems(41, 4),
    },
  ]

  // ── DOM ──────────────────────────────────────────────────────────────────
  const PLANE_W = 2200
  const PLANE_H = 1500
  const paletteName = options.palette && PALETTES[options.palette] ? options.palette : 'grey'
  const reducedMotion = Boolean(options.reducedMotion)
  const scene = document.createElement('div')
  scene.className = 'nf-dynbg-scene'
  const planeWrap = document.createElement('div')
  planeWrap.className = 'nf-dynbg-plane-wrap'
  const plane = document.createElement('canvas')
  plane.className = 'nf-dynbg-plane'
  plane.width = PLANE_W
  plane.height = PLANE_H
  const anim = document.createElement('canvas')
  anim.className = 'nf-dynbg-anim'
  anim.width = PLANE_W
  anim.height = PLANE_H
  planeWrap.append(plane, anim)
  scene.append(planeWrap)
  container.replaceChildren(scene)
  const pctx = plane.getContext('2d')
  const actx = anim.getContext('2d')

  // ── State ────────────────────────────────────────────────────────────────
  const TIMING = { out: 0.85, hold: 0.24, in: 0.85 }
  const AUTO_ADVANCE = 8.0

  let currentPage = 0
  let paused = reducedMotion
  let autoAdvanceEnabled = !reducedMotion
  let elapsed = 0
  let pageTime = 0
  let lastTs = 0
  let transition = null
  let lastAnimTick = -1
  let animDirty = true
  let rafId = 0
  let closing = null
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }

  // Offscreen layers used to fade the simulated plane pixels themselves.
  const iconLayer = document.createElement('canvas')
  iconLayer.width = PLANE_W
  iconLayer.height = PLANE_H
  const ilctx = iconLayer.getContext('2d')
  const contentCanvas = document.createElement('canvas')
  contentCanvas.width = PLANE_W
  contentCanvas.height = PLANE_H
  const cctx = contentCanvas.getContext('2d')
  const MASK_CELL = 5
  const MASK_SPAN = 0.16
  const MASK_COLS = Math.ceil(PLANE_W / MASK_CELL)
  const MASK_ROWS = Math.ceil(PLANE_H / MASK_CELL)
  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = MASK_COLS
  maskCanvas.height = MASK_ROWS
  const maskCtx = maskCanvas.getContext('2d')
  const maskImage = maskCtx.createImageData(MASK_COLS, MASK_ROWS)
  const maskOrders = new Float32Array(MASK_COLS * MASK_ROWS)

  let activePalette = null
  const resolveTheme = () => {
    const root = document.documentElement
    const dark = root.dataset.theme === 'dark'
      || (!root.dataset.theme && window.matchMedia('(prefers-color-scheme: dark)').matches)
    const pageBg = getComputedStyle(root).getPropertyValue('--page').trim() || (dark ? '#101010' : '#f7f7f5')
    const base = (dark ? DARK_PALETTES : PALETTES)[paletteName] || PALETTES.grey
    return { dark, palette: { ...base, bg: pageBg } }
  }
  const currentPalette = () => activePalette
  const clamp01 = (v) => Math.max(0, Math.min(1, v))
  const easeInOutCubic = (v) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2)
  const easeOutCubic = (v) => 1 - Math.pow(1 - clamp01(v), 3)

  // ── Static icon field rendering ──────────────────────────────────────────
  function drawItem(ctx, item, palette) {
    const source = item.type === 'text' ? textGrid(item.text) : ICONS[item.name]
    if (!source) return
    // Every element uses the same PITCH/TILE pixel unit. Background icons are
    // 1×1 (24×24 tiles = 168px) so they tile evenly without overlapping.
    const expand = item.type === 'text' ? 2 : 1
    const x0 = Math.round(item.x)
    const y0 = Math.round(item.y)
    const shadowX = 4
    const shadowY = 5
    const tiles = []
    for (const [cx, cy] of source.cells) {
      for (let ey = 0; ey < expand; ey++) {
        for (let ex = 0; ex < expand; ex++) tiles.push([cx * expand + ex, cy * expand + ey])
      }
    }
    ctx.fillStyle = palette.shadow
    for (let i = 0; i < tiles.length; i++) {
      ctx.fillRect(x0 + tiles[i][0] * PITCH + shadowX, y0 + tiles[i][1] * PITCH + shadowY, TILE, TILE)
    }
    for (let i = 0; i < tiles.length; i++) {
      const px = x0 + tiles[i][0] * PITCH
      const py = y0 + tiles[i][1] * PITCH
      ctx.fillStyle = palette.icon
      ctx.fillRect(px, py, TILE, TILE)
      ctx.fillStyle = palette.tileLight
      ctx.fillRect(px, py, TILE, 1)
      ctx.fillRect(px, py, 1, TILE)
      ctx.fillStyle = palette.tileDark
      ctx.fillRect(px, py + TILE - 1, TILE, 1)
      ctx.fillRect(px + TILE - 1, py, 1, TILE)
    }
  }

  function renderIconLayer(index, palette) {
    ilctx.clearRect(0, 0, PLANE_W, PLANE_H)
    for (const item of PAGES[index].items) drawItem(ilctx, item, palette)
  }

  function renderPlane(index, palette) {
    renderIconLayer(index, palette)
    pctx.fillStyle = palette.bg
    pctx.fillRect(0, 0, PLANE_W, PLANE_H)
    pctx.drawImage(iconLayer, 0, 0)
  }

  // ── Animated pixel desktop layer (drawn on the same tilted plane) ────────
  const PITCH = 6
  const TILE = 5

  function tile(ctx, ox, oy, col, row, w, h, color) {
    ctx.fillStyle = color
    for (let r = 0; r < h; r++) {
      const py = oy + (row + r) * PITCH
      for (let c = 0; c < w; c++) ctx.fillRect(ox + (col + c) * PITCH, py, TILE, TILE)
    }
  }

  // 2-tile strokes match the 2-unit line weight of the Pixelarticons wall.
  function frameTiles(ctx, ox, oy, col, row, w, h, color, t = 2) {
    tile(ctx, ox, oy, col, row, w, t, color)
    tile(ctx, ox, oy, col, row + h - t, w, t, color)
    tile(ctx, ox, oy, col, row, t, h, color)
    tile(ctx, ox, oy, col + w - t, row, t, h, color)
  }

  function textCols(text) {
    return text.length * 6 - 1
  }

  function textTiles(ctx, ox, oy, col, row, text, color) {
    ctx.fillStyle = color
    let cursor = col
    for (const raw of String(text).toUpperCase()) {
      const glyph = FONT[raw] || FONT['?']
      for (let gy = 0; gy < 7; gy++) {
        const py = oy + (row + gy) * PITCH
        for (let gx = 0; gx < 5; gx++) {
          if (glyph[gy][gx] === '1') ctx.fillRect(ox + (cursor + gx) * PITCH, py, TILE, TILE)
        }
      }
      cursor += 6
    }
  }

  function drawWindow(ctx, x, y, cols, rows, title, palette) {
    const ox = Math.round(x)
    const oy = Math.round(y)
    const wpx = cols * PITCH
    const hpx = rows * PITCH
    ctx.fillStyle = palette.shadow
    ctx.fillRect(ox + 6, oy + 7, wpx, hpx)
    ctx.fillStyle = palette.bg
    ctx.fillRect(ox + 2 * PITCH, oy + 2 * PITCH, wpx - 4 * PITCH, hpx - 4 * PITCH)
    frameTiles(ctx, ox, oy, 0, 0, cols, rows, palette.icon, 2)
    // Inverted title bar: one row of breathing room below the top border,
    // then the title text in the background colour on an ink band.
    tile(ctx, ox, oy, 2, 2, cols - 4, 9, palette.icon)
    frameTiles(ctx, ox, oy, 4, 3, 6, 6, palette.bg, 2)
    const tw = textCols(title)
    const tx = Math.max(12, Math.floor((cols - tw) / 2))
    textTiles(ctx, ox, oy, tx, 3, title, palette.bg)
  }

  function drawButton(ctx, ox, oy, col, row, w, h, label, palette, pressed = false) {
    const tx = col + Math.floor((w - textCols(label)) / 2)
    const ty = row + Math.floor((h - 7) / 2)
    if (pressed) {
      tile(ctx, ox, oy, col, row, w, h, palette.icon)
      textTiles(ctx, ox, oy, tx, ty, label, palette.bg)
    } else {
      frameTiles(ctx, ox, oy, col, row, w, h, palette.icon, 2)
      textTiles(ctx, ox, oy, tx, ty, label, palette.icon)
    }
  }

  function drawToggle(ctx, ox, oy, col, row, on, palette) {
    frameTiles(ctx, ox, oy, col, row, 17, 11, palette.icon, 2)
    if (on) tile(ctx, ox, oy, col + 9, row + 2, 6, 7, palette.icon)
    else tile(ctx, ox, oy, col + 2, row + 2, 6, 7, palette.icon)
  }

  function drawSlider(ctx, ox, oy, col, row, w, value, palette) {
    tile(ctx, ox, oy, col + 2, row + 4, w - 4, 3, palette.icon)
    const knob = col + 2 + Math.round((w - 13) * clamp01(value))
    frameTiles(ctx, ox, oy, knob, row, 9, 11, palette.icon, 2)
    tile(ctx, ox, oy, knob + 3, row + 3, 3, 5, palette.bg)
  }

  function drawDropdown(ctx, ox, oy, col, row, w, value, palette) {
    frameTiles(ctx, ox, oy, col, row, w, 15, palette.icon, 2)
    textTiles(ctx, ox, oy, col + 4, row + 4, value, palette.icon)
    const ax = col + w - 10
    const ay = row + 6
    tile(ctx, ox, oy, ax, ay, 5, 1, palette.icon)
    tile(ctx, ox, oy, ax + 1, ay + 1, 3, 1, palette.icon)
    tile(ctx, ox, oy, ax + 2, ay + 2, 1, 1, palette.icon)
  }

  function drawMenu(ctx, ox, oy, col, row, w, items, palette, hoverIndex = -1) {
    const h = 6 + items.length * 11
    ctx.fillStyle = palette.shadow
    ctx.fillRect(ox + col * PITCH + 6, oy + row * PITCH + 7, w * PITCH, h * PITCH)
    ctx.fillStyle = palette.bg
    ctx.fillRect(ox + (col + 2) * PITCH, oy + (row + 2) * PITCH, (w - 4) * PITCH, (h - 4) * PITCH)
    frameTiles(ctx, ox, oy, col, row, w, h, palette.icon, 2)
    items.forEach((label, i) => {
      const r = row + 3 + i * 11
      if (i === hoverIndex) tile(ctx, ox, oy, col + 2, r, w - 4, 9, palette.icon)
      textTiles(ctx, ox, oy, col + 5, r + 1, label, i === hoverIndex ? palette.bg : palette.icon)
    })
  }

  function drawProgress(ctx, ox, oy, col, row, w, h, progress, palette) {
    frameTiles(ctx, ox, oy, col, row, w, h, palette.icon, 2)
    const filled = Math.round((w - 4) * clamp01(progress))
    if (filled > 0) tile(ctx, ox, oy, col + 2, row + 2, filled, h - 4, palette.icon)
  }

  function drawCheck(ctx, ox, oy, col, row, palette) {
    for (let i = 0; i < 4; i++) tile(ctx, ox, oy, col + i, row + 3 + i, 2, 2, palette.icon)
    for (let i = 0; i < 6; i++) tile(ctx, ox, oy, col + 3 + i, row + 6 - i, 2, 2, palette.icon)
  }

  function drawToast(ctx, x, y, text, palette, checked = false) {
    const ox = Math.round(x)
    const oy = Math.round(y)
    const w = textCols(text) + (checked ? 20 : 10)
    const h = 15
    ctx.fillStyle = palette.shadow
    ctx.fillRect(ox + 6, oy + 7, w * PITCH, h * PITCH)
    ctx.fillStyle = palette.bg
    ctx.fillRect(ox + 2 * PITCH, oy + 2 * PITCH, (w - 4) * PITCH, (h - 4) * PITCH)
    frameTiles(ctx, ox, oy, 0, 0, w, h, palette.icon, 2)
    textTiles(ctx, ox, oy, 4, 4, text, palette.icon)
    if (checked) drawCheck(ctx, ox, oy, 4 + textCols(text) + 3, 4, palette)
  }

  function drawMiniIcon(ctx, ox, oy, name, col, row, tiles, color) {
    const icon = ICONS[name]
    if (!icon) return
    const cells = new Set()
    for (const [cx, cy] of icon.cells) {
      const mx = Math.floor((cx * tiles) / 24)
      const my = Math.floor((cy * tiles) / 24)
      cells.add(my * tiles + mx)
    }
    ctx.fillStyle = color
    for (const key of cells) {
      const my = Math.floor(key / tiles)
      const mx = key % tiles
      ctx.fillRect(ox + (col + mx) * PITCH, oy + (row + my) * PITCH, TILE, TILE)
    }
  }

  const CURSOR_ROWS = [
    '1.......',
    '11......',
    '1.1.....',
    '1..1....',
    '1...1...',
    '1....1..',
    '1.....1.',
    '1......1',
    '1...1111',
    '1..1....',
    '11..1...',
    '1....1..',
  ]
  const CURSOR_CELLS = []
  const CURSOR_FILL = new Set()
  CURSOR_ROWS.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      if (ch === '1') {
        CURSOR_CELLS.push([x, y])
        CURSOR_FILL.add(`${x},${y}`)
      }
    })
  })
  const CURSOR_BORDER = new Set()
  for (const [x, y] of CURSOR_CELLS) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const key = `${x + dx},${y + dy}`
        if (!CURSOR_FILL.has(key)) CURSOR_BORDER.add(key)
      }
    }
  }

  function drawPlaneCursor(ctx, x, y, palette) {
    const px = Math.round(x)
    const py = Math.round(y)
    ctx.fillStyle = palette.bg
    for (const key of CURSOR_BORDER) {
      const [cx, cy] = key.split(',').map(Number)
      ctx.fillRect(px + cx * PITCH - 1, py + cy * PITCH - 1, TILE + 2, TILE + 2)
    }
    ctx.fillStyle = palette.ui
    for (const [cx, cy] of CURSOR_CELLS) ctx.fillRect(px + cx * PITCH, py + cy * PITCH, TILE, TILE)
  }

  function drawSpark(ctx, x, y, age, palette) {
    if (age < 0 || age > 0.5) return
    const p = age / 0.5
    ctx.globalAlpha = 1 - p
    ctx.fillStyle = palette.ui
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6 + 0.3
      const dist = (i % 2 === 0 ? 28 : 17) * (0.4 + p * 1.1)
      ctx.fillRect(Math.round(x + Math.cos(angle) * dist) - 3, Math.round(y + Math.sin(angle) * dist) - 3, 7, 7)
    }
    ctx.globalAlpha = 1
  }

  function keyPos(t, keys) {
    if (t <= keys[0].t) return { x: keys[0].x, y: keys[0].y }
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1]
      const b = keys[i]
      if (t <= b.t) {
        const k = easeInOutCubic(clamp01((t - a.t) / Math.max(0.001, b.t - a.t)))
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
      }
    }
    const last = keys[keys.length - 1]
    return { x: last.x, y: last.y }
  }

  function drawClicks(ctx, t, clickTimes, keys, palette) {
    for (const ct of clickTimes) {
      if (t >= ct && t < ct + 0.5) {
        const cp = keyPos(ct, keys)
        drawSpark(ctx, cp.x, cp.y, t - ct, palette)
      }
    }
  }

  function typed(text, start, rate, t) {
    if (t < start) return ''
    // Show the first character immediately at `start` so there is never a
    // blank frame between a selection clearing and the replacement text.
    return text.slice(0, Math.min(text.length, Math.floor((t - start) / rate) + 1))
  }

  // ── 01 FILES: roomy file manager with icons, selection, progress dialog ──
  function animDesktop(ctx, t, palette) {
    const cols = 116
    const rows = 70
    const startX = 752
    const startY = 480
    const dragStart = 0.8
    const dragEnd = 2.0
    const dragDx = 40
    const dragDy = 20
    const d = easeInOutCubic(clamp01((t - dragStart) / (dragEnd - dragStart)))
    const wx = startX + dragDx * d
    const wy = startY + dragDy * d

    drawWindow(ctx, wx, wy, cols, rows, 'FILES', palette)

    // Path bar + OPEN button.
    textTiles(ctx, wx, wy, 6, 15, t >= 6.7 ? 'PICS' : 'DOCS', palette.icon)
    const openPressed = t >= 2.85 && t < 3.0
    drawButton(ctx, wx, wy, 79, 13, 31, 15, 'OPEN', palette, openPressed)
    tile(ctx, wx, wy, 2, 30, cols - 4, 2, palette.icon)

    // Sidebar with generous row spacing.
    tile(ctx, wx, wy, 32, 32, 2, 35, palette.icon)
    const sidebarItems = [
      { label: 'HOME', row: 34 },
      { label: 'DOCS', row: 46 },
      { label: 'PICS', row: 58 },
    ]
    const activeSidebar = t >= 6.7 ? 'PICS' : 'DOCS'
    for (const item of sidebarItems) {
      const active = item.label === activeSidebar
      if (active) tile(ctx, wx, wy, 4, item.row - 1, 26, 9, palette.icon)
      textTiles(ctx, wx, wy, 6, item.row, item.label, active ? palette.bg : palette.icon)
    }

    // File list with mini Pixelarticons.
    const files = [
      { label: 'README.MD', icon: 'file-text', row: 34 },
      { label: 'NOTES.TXT', icon: 'note', row: 46 },
      { label: 'LOGO.PNG', icon: 'image', row: 58 },
    ]
    const activeFile = t >= 6.7 ? 'LOGO.PNG' : t >= 2.45 ? 'NOTES.TXT' : ''
    for (const file of files) {
      const active = file.label === activeFile
      if (active) tile(ctx, wx, wy, 36, file.row - 1, 73, 9, palette.icon)
      const ink = active ? palette.bg : palette.icon
      drawMiniIcon(ctx, wx, wy, file.icon, 38, file.row - 1, 9, ink)
      textTiles(ctx, wx, wy, 52, file.row, file.label, ink)
    }

    // Progress dialog overlay.
    if (t >= 2.95 && t < 6.2) {
      const dx0 = wx + 30 * PITCH
      const dy0 = wy + 28 * PITCH
      const done = t >= 5.3
      ctx.fillStyle = palette.shadow
      ctx.fillRect(dx0 + 6, dy0 + 7, 56 * PITCH, 26 * PITCH)
      ctx.fillStyle = palette.bg
      ctx.fillRect(dx0 + 2 * PITCH, dy0 + 2 * PITCH, 52 * PITCH, 22 * PITCH)
      frameTiles(ctx, dx0, dy0, 0, 0, 56, 26, palette.icon, 2)
      const label = done ? 'DONE' : 'OPENING'
      const tx = Math.floor((56 - textCols(label)) / 2)
      textTiles(ctx, dx0, dy0, tx, 5, label, palette.icon)
      if (done) drawCheck(ctx, dx0, dy0, tx + textCols(label) + 4, 5, palette)
      drawProgress(ctx, dx0, dy0, 7, 14, 42, 8, clamp01((t - 3.05) / 2.2), palette)
    }

    const keys = [
      { t: 0, x: startX + 340, y: startY + 76 },
      { t: 0.45, x: startX + 340, y: startY + 30 },
      { t: dragStart, x: startX + 340, y: startY + 30 },
      { t: dragEnd, x: startX + 340 + dragDx, y: startY + 30 + dragDy },
      { t: 2.4, x: wx + 60 * PITCH, y: wy + 49 * PITCH },
      { t: 2.8, x: wx + 94 * PITCH, y: wy + 20 * PITCH },
      { t: 6.5, x: wx + 94 * PITCH, y: wy + 20 * PITCH },
      { t: 6.65, x: wx + 16 * PITCH, y: wy + 61 * PITCH },
      { t: 8.0, x: wx + 16 * PITCH, y: wy + 61 * PITCH },
    ]
    const pos = keyPos(t, keys)
    drawPlaneCursor(ctx, pos.x, pos.y, palette)
    drawClicks(ctx, t, [2.45, 2.85, 6.7], keys, palette)
  }

  // ── 02 EDITOR: code editor + terminal output window ──────────────────────
  function animCode(ctx, t, palette) {
    const cols = 124
    const rows = 82
    const startX = 728
    const startY = 436
    const dragStart = 0.3
    const dragEnd = 1.3
    const dragDx = -20
    const dragDy = 25
    const d = easeInOutCubic(clamp01((t - dragStart) / (dragEnd - dragStart)))
    const wx = startX + dragDx * d
    const wy = startY + dragDy * d

    drawWindow(ctx, wx, wy, cols, rows, 'EDITOR', palette)

    // Tab bar + RUN button.
    textTiles(ctx, wx, wy, 6, 16, 'MAIN.TS', palette.icon)
    const runPressed = t >= 4.5 && t < 4.65
    drawButton(ctx, wx, wy, 90, 13, 27, 15, 'RUN', palette, runPressed)
    tile(ctx, wx, wy, 2, 30, cols - 4, 2, palette.icon)

    // Sidebar file tree.
    tile(ctx, wx, wy, 28, 32, 2, 35, palette.icon)
    const files = [
      { label: 'APP', row: 35, active: true },
      { label: 'UI', row: 47, active: false },
      { label: 'API', row: 59, active: false },
    ]
    for (const file of files) {
      if (file.active) tile(ctx, wx, wy, 4, file.row - 1, 23, 9, palette.icon)
      textTiles(ctx, wx, wy, 6, file.row, file.label, file.active ? palette.bg : palette.icon)
    }

    // Line numbers and code lines.
    const l1 = typed('const app =', 1.7, 0.06, t)
    const l2 = typed('() => run()', 2.5, 0.06, t)
    const l3 = typed('// ship it', 3.3, 0.06, t)
    textTiles(ctx, wx, wy, 34, 36, '1', palette.icon)
    textTiles(ctx, wx, wy, 34, 48, '2', palette.icon)
    textTiles(ctx, wx, wy, 34, 60, '3', palette.icon)
    if (l1) textTiles(ctx, wx, wy, 44, 36, l1, palette.icon)
    if (l2) textTiles(ctx, wx, wy, 44, 48, l2, palette.icon)
    if (l3) textTiles(ctx, wx, wy, 44, 60, l3, palette.icon)
    if (t >= 1.7 && t < 4.1 && Math.floor(t * 4) % 2 === 0) {
      const active = t < 2.5 ? { row: 36, text: l1 } : t < 3.3 ? { row: 48, text: l2 } : { row: 60, text: l3 }
      tile(ctx, wx, wy, 44 + active.text.length * 6, active.row, 1, 7, palette.ui)
    }

    // Status bar with build progress.
    tile(ctx, wx, wy, 2, 68, cols - 4, 2, palette.icon)
    textTiles(ctx, wx, wy, 6, 71, 'BUILD', palette.icon)
    const progress = clamp01((t - 4.6) / 1.7)
    drawProgress(ctx, wx, wy, 40, 71, 38, 8, progress, palette)
    textTiles(ctx, wx, wy, 82, 71, `${Math.round(progress * 100)}%`, palette.icon)
    if (t >= 6.4) drawCheck(ctx, wx, wy, 110, 71, palette)

    // Terminal output window slides in below the editor after RUN.
    if (t >= 4.55) {
      const slide = (1 - easeOutCubic(clamp01((t - 4.55) / 0.3))) * 24
      // Sit to the right of the (dragged) editor with a 3-column gap so the
      // terminal never overlaps the editor frame or status check.
      const tx0 = startX + dragDx + cols * PITCH + 3 * PITCH
      const ty0 = startY + 60 + slide
      drawWindow(ctx, tx0, ty0, 68, 46, 'TERMINAL', palette)
      textTiles(ctx, tx0, ty0, 4, 15, '> RUN', palette.icon)
      if (t >= 4.9) textTiles(ctx, tx0, ty0, 4, 25, '> BUILDING', palette.icon)
      if (t >= 6.3) {
        textTiles(ctx, tx0, ty0, 4, 35, '> OK', palette.icon)
        drawCheck(ctx, tx0, ty0, 30, 35, palette)
      }
    }

    const keys = [
      { t: 0, x: startX + 360, y: startY + 86 },
      { t: 0.28, x: startX + 360, y: startY + 30 },
      { t: dragStart, x: startX + 360, y: startY + 30 },
      { t: dragEnd, x: startX + 360 + dragDx, y: startY + 30 + dragDy },
      { t: 1.55, x: wx + 44 * PITCH, y: wy + 39 * PITCH },
      { t: 4.2, x: wx + 44 * PITCH, y: wy + 39 * PITCH },
      { t: 4.45, x: wx + 103 * PITCH, y: wy + 20 * PITCH },
      { t: 8.0, x: wx + 103 * PITCH, y: wy + 20 * PITCH },
    ]
    const pos = keyPos(t, keys)
    drawPlaneCursor(ctx, pos.x, pos.y, palette)
    drawClicks(ctx, t, [1.6, 4.5], keys, palette)
  }

  // ── 03 POST: document editor with toolbar, selection, save toast ─────────
  function animWrite(ctx, t, palette) {
    const cols = 112
    const rows = 82
    const startX = 764
    const startY = 444
    const dragStart = 0.3
    const dragEnd = 1.4
    const dragDx = 40
    const dragDy = 20
    const d = easeInOutCubic(clamp01((t - dragStart) / (dragEnd - dragStart)))
    const wx = startX + dragDx * d
    const wy = startY + dragDy * d

    drawWindow(ctx, wx, wy, cols, rows, 'POST.MD', palette)

    // Toolbar: B / I / U buttons, character count and SAVE.
    const boldOn = t >= 3.4
    drawButton(ctx, wx, wy, 6, 13, 15, 15, 'B', palette, boldOn)
    drawButton(ctx, wx, wy, 24, 13, 15, 15, 'I', palette)
    drawButton(ctx, wx, wy, 42, 13, 15, 15, 'U', palette)
    textTiles(ctx, wx, wy, 58, 17, t >= 3.3 ? '29C' : '35C', palette.icon)
    const savePressed = t >= 4.0 && t < 4.15
    drawButton(ctx, wx, wy, 78, 13, 31, 15, 'SAVE', palette, savePressed)
    tile(ctx, wx, wy, 2, 30, cols - 4, 2, palette.icon)

    // Document lines.
    textTiles(ctx, wx, wy, 8, 36, 'A SMALL BLOG', palette.icon)
    textTiles(ctx, wx, wy, 8, 60, 'AND CODE.', palette.icon)
    const line2 = 'FOR SLOW IDEAS'
    const selStart = 1.8
    const selEnd = 2.6
    const selK = easeInOutCubic(clamp01((t - selStart) / (selEnd - selStart)))
    const selChars = Math.floor(line2.length * selK)
    if (t >= selStart && t < 2.7) {
      if (selChars > 0) {
        ctx.fillStyle = palette.ui
        ctx.fillRect(wx + 8 * PITCH - 2, wy + 47 * PITCH - 2, selChars * 6 * PITCH, 9 * PITCH + 2)
        textTiles(ctx, wx, wy, 8, 48, line2.slice(0, selChars), palette.bg)
      }
      if (selChars < line2.length) textTiles(ctx, wx, wy, 8 + selChars * 6, 48, line2.slice(selChars), palette.icon)
    }
    if (t >= 2.7) {
      const replacement = typed('NEW POST', 2.7, 0.075, t)
      if (replacement) textTiles(ctx, wx, wy, 8, 48, replacement, palette.icon)
    }

    // Status bar with save progress.
    tile(ctx, wx, wy, 2, 68, cols - 4, 2, palette.icon)
    const progress = clamp01((t - 4.1) / 1.8)
    drawProgress(ctx, wx, wy, 8, 71, 50, 8, progress, palette)
    textTiles(ctx, wx, wy, 62, 71, `${Math.round(progress * 100)}%`, palette.icon)
    if (t >= 6.0) drawCheck(ctx, wx, wy, 92, 71, palette)

    // Saved toast slides in below the window.
    if (t >= 6.05) {
      const slide = (1 - easeOutCubic(clamp01((t - 6.05) / 0.35))) * 24
      drawToast(ctx, wx + 330 + slide, wy + rows * PITCH + 12 + slide, 'SAVED', palette, true)
    }

    const keys = [
      { t: 0, x: startX + 340, y: startY + 86 },
      { t: 0.28, x: startX + 340, y: startY + 30 },
      { t: dragStart, x: startX + 340, y: startY + 30 },
      { t: dragEnd, x: startX + 340 + dragDx, y: startY + 30 + dragDy },
      { t: 1.8, x: wx + 8 * PITCH, y: wy + 51 * PITCH },
      { t: 2.6, x: wx + (8 + textCols(line2)) * PITCH, y: wy + 51 * PITCH },
      { t: 3.15, x: wx + (8 + textCols(line2)) * PITCH, y: wy + 51 * PITCH },
      { t: 3.35, x: wx + 13 * PITCH, y: wy + 20 * PITCH },
      { t: 3.6, x: wx + 13 * PITCH, y: wy + 20 * PITCH },
      { t: 3.95, x: wx + 93 * PITCH, y: wy + 20 * PITCH },
      { t: 8.0, x: wx + 93 * PITCH, y: wy + 20 * PITCH },
    ]
    const pos = keyPos(t, keys)
    if (t >= selStart && t <= selEnd) {
      // Keep the cursor exactly on the selection edge (same eased progress).
      pos.x = wx + (8 + (selChars > 0 ? selChars * 6 - 1 : 0)) * PITCH
      pos.y = wy + 51 * PITCH
    }
    drawPlaneCursor(ctx, pos.x, pos.y, palette)
    drawClicks(ctx, t, [3.4, 4.0], keys, palette)
  }

  // ── 04 PUBLISH: settings dialog with dropdown, toggle, slider, toast ─────
  function animPublish(ctx, t, palette) {
    const cols = 88
    const rows = 84
    const startX = 836
    const startY = 428
    const dragStart = 6.0
    const dragEnd = 7.2
    const dragDx = 50
    const dragDy = -20
    const d = easeInOutCubic(clamp01((t - dragStart) / (dragEnd - dragStart)))
    const wx = startX + dragDx * d
    const wy = startY + dragDy * d

    drawWindow(ctx, wx, wy, cols, rows, 'PUBLISH', palette)

    // Target dropdown.
    textTiles(ctx, wx, wy, 6, 17, 'ENV', palette.icon)
    const target = t >= 0.95 ? 'STAGE' : 'PROD'
    drawDropdown(ctx, wx, wy, 36, 13, 46, target, palette)

    // Auto toggle.
    textTiles(ctx, wx, wy, 6, 35, 'AUTO', palette.icon)
    const toggleOn = t >= 1.5
    drawToggle(ctx, wx, wy, 36, 32, toggleOn, palette)

    // Speed slider dragged from 25% to 85%.
    textTiles(ctx, wx, wy, 6, 48, 'SPEED', palette.icon)
    const sliderValue = t < 1.95 ? 0.25 : 0.25 + 0.6 * easeInOutCubic(clamp01((t - 1.95) / 0.8))
    drawSlider(ctx, wx, wy, 36, 45, 42, sliderValue, palette)

    // Progress bar + percentage + GO button.
    const progress = clamp01((t - 3.25) / 2.4)
    const pct = `${Math.round(progress * 100)}%`
    const menuOpen = t >= 0.45 && t < 0.95
    // Keep the percentage hidden while the dropdown menu is open so it never
    // peeks out from under the menu edge.
    if (!menuOpen) textTiles(ctx, wx, wy, 84 - textCols(pct), 57, pct, palette.icon)
    const goPressed = t >= 3.15 && t < 3.3
    drawButton(ctx, wx, wy, 6, 62, 31, 15, t >= 5.7 ? 'OK' : 'GO', palette, goPressed)
    drawProgress(ctx, wx, wy, 42, 65, 38, 9, progress, palette)

    // Dropdown menu overlays the dialog while open.
    if (menuOpen) {
      drawMenu(ctx, wx, wy, 36, 28, 46, ['PROD', 'STAGE'], palette, t >= 0.62 ? 1 : 0)
    }

    // Toast slides in below the window after publishing.
    if (t >= 5.7) {
      const slide = (1 - easeOutCubic(clamp01((t - 5.7) / 0.35))) * 24
      drawToast(ctx, startX + 100 + slide, startY + rows * PITCH + 12 + slide, 'LIVE!', palette, true)
    }

    const keys = [
      { t: 0, x: startX + 300, y: startY + 90 },
      { t: 0.4, x: startX + 59 * PITCH, y: startY + 20 * PITCH },
      { t: 0.72, x: startX + 58 * PITCH, y: startY + 46 * PITCH },
      { t: 1.3, x: startX + 44 * PITCH, y: startY + 37 * PITCH },
      { t: 1.95, x: startX + 49 * PITCH, y: startY + 50 * PITCH },
      { t: 2.75, x: startX + 67 * PITCH, y: startY + 50 * PITCH },
      { t: 3.05, x: startX + 21 * PITCH, y: startY + 69 * PITCH },
      { t: 5.9, x: startX + 21 * PITCH, y: startY + 69 * PITCH },
      { t: dragStart, x: startX + 240, y: startY + 30 },
      { t: dragEnd, x: startX + 240 + dragDx, y: startY + 30 + dragDy },
      { t: 8.0, x: startX + 240 + dragDx, y: startY + 30 + dragDy },
    ]
    const pos = keyPos(t, keys)
    drawPlaneCursor(ctx, pos.x, pos.y, palette)
    drawClicks(ctx, t, [0.45, 0.95, 1.5, 1.95, 3.15], keys, palette)
  }

  const ANIM_PAGES = [animDesktop, animCode, animWrite, animPublish]

  function drawAnimScene(ctx) {
    const fn = ANIM_PAGES[currentPage]
    if (fn) fn(ctx, pageTime, currentPalette())
  }

  function renderAnim() {
    actx.clearRect(0, 0, PLANE_W, PLANE_H)
    drawAnimScene(actx)
  }

  // ── Theme / page state ───────────────────────────────────────────────────
  function applyTheme() {
    const resolved = resolveTheme()
    activePalette = resolved.palette
    scene.style.backgroundColor = activePalette.bg
    scene.dataset.theme = resolved.dark ? 'dark' : 'light'
    renderPlane(currentPage, activePalette)
    renderAnim()
    animDirty = true
    if (transition) {
      if (transition.phase === 'out') renderTransitionFrame(clamp01(transition.time / TIMING.out), 'out')
      else if (transition.phase === 'hold') renderTransitionFrame(1, 'out')
      else renderTransitionFrame(clamp01(transition.time / TIMING.in), 'in')
    }
  }

  function setPage(index) {
    currentPage = ((index % PAGES.length) + PAGES.length) % PAGES.length
    renderPlane(currentPage, currentPalette())
    pageTime = 0
    animDirty = true
    scene.dataset.page = String(currentPage + 1)
    updateCamera(0)
  }

  // ── Transition: fade the plane's own pixels left→right, no overlay ───────
  function hash2(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    h ^= h >>> 16
    return (h >>> 0) / 4294967295
  }

  function initMaskOrders() {
    for (let r = 0; r < MASK_ROWS; r++) {
      for (let c = 0; c < MASK_COLS; c++) {
        const raw = (c / MASK_COLS) * 0.78 + hash2(c, r) * 0.22
        // Normalise into [0, 1 - MASK_SPAN] so progress=1 fully hides/reveals
        // every cell (no residual pixels at the right edge during hold/in).
        maskOrders[r * MASK_COLS + c] = raw * (1 - MASK_SPAN)
      }
    }
  }

  function renderTransitionFrame(progress, mode) {
    const palette = currentPalette()
    cctx.clearRect(0, 0, PLANE_W, PLANE_H)
    cctx.drawImage(iconLayer, 0, 0)
    drawAnimScene(cctx)

    const data = maskImage.data
    for (let i = 0; i < maskOrders.length; i++) {
      const order = maskOrders[i]
      let f
      if (mode === 'out') f = 1 - clamp01((progress - order) / MASK_SPAN)
      else f = clamp01((progress - order) / MASK_SPAN)
      data[i * 4 + 3] = Math.round(f * 255)
    }
    maskCtx.putImageData(maskImage, 0, 0)
    cctx.save()
    cctx.globalCompositeOperation = 'destination-in'
    cctx.imageSmoothingEnabled = false
    cctx.drawImage(maskCanvas, 0, 0, PLANE_W, PLANE_H)
    cctx.restore()

    pctx.fillStyle = palette.bg
    pctx.fillRect(0, 0, PLANE_W, PLANE_H)
    pctx.drawImage(contentCanvas, 0, 0)
  }

  function startTransition(to) {
    if (closing) return
    if (transition) return
    if (to === currentPage) return
    if (reducedMotion) {
      setPage(to)
      return
    }
    transition = { phase: 'out', time: 0, to, tick: -1 }
    // Composite the current scene (icons + animated window) onto the plane
    // canvas BEFORE hiding the animated layer. Otherwise one painted frame
    // exposes the bare icon field underneath the window.
    renderTransitionFrame(0, 'out')
    anim.style.visibility = 'hidden'
  }

  /**
   * Fade the whole pixel scene into the page background using the same
   * left-to-right pixel dissolve as page switches. Resolves when the scene is
   * fully faded so the host can unmount the layer.
   */
  function pixelFadeOut() {
    if (closing) return closing.promise
    if (reducedMotion || destroyed) return Promise.resolve()
    let resolveFn
    const promise = new Promise((resolve) => { resolveFn = resolve })
    transition = null
    closing = { promise, resolve: resolveFn, time: 0, tick: -1 }
    renderTransitionFrame(0, 'out')
    anim.style.visibility = 'hidden'
    if (!rafId) {
      lastTs = 0
      rafId = window.requestAnimationFrame(frame)
    }
    return promise
  }

  function cancelPixelFadeOut() {
    if (!closing) return
    const done = closing.resolve
    closing = null
    anim.style.visibility = 'visible'
    renderPlane(currentPage, currentPalette())
    renderAnim()
    if (!rafId && !reducedMotion && !destroyed) {
      lastTs = 0
      rafId = window.requestAnimationFrame(frame)
    }
    done()
  }

  function nextPage() {
    startTransition((currentPage + 1) % PAGES.length)
  }

  function updateTransition(dt) {
    const tr = transition
    tr.time += dt
    if (tr.phase === 'out') {
      const p = clamp01(tr.time / TIMING.out)
      const tick = Math.floor(tr.time * 24)
      if (tick !== tr.tick) {
        tr.tick = tick
        renderTransitionFrame(p, 'out')
      }
      if (tr.time >= TIMING.out) {
        tr.phase = 'hold'
        tr.time = 0
        tr.tick = -1
        renderTransitionFrame(1, 'out')
      }
    } else if (tr.phase === 'hold') {
      if (tr.time >= TIMING.hold) {
        setPage(tr.to)
        tr.phase = 'in'
        tr.time = 0
        tr.tick = -1
        renderTransitionFrame(0, 'in')
      }
    } else {
      const p = clamp01(tr.time / TIMING.in)
      const tick = Math.floor(tr.time * 24)
      if (tick !== tr.tick) {
        tr.tick = tick
        renderTransitionFrame(p, 'in')
      }
      if (tr.time >= TIMING.in) {
        transition = null
        anim.style.visibility = 'visible'
        pageTime = 0
        animDirty = true
        renderPlane(currentPage, currentPalette())
      }
    }
  }

  // ── Slow camera pan + mouse parallax ─────────────────────────────────────
  function updateCamera(dt) {
    if (dt > 0) {
      const k = Math.min(1, dt * 3.2)
      pointer.x += (pointer.tx - pointer.x) * k
      pointer.y += (pointer.ty - pointer.y) * k
    }
    const cam = PAGES[currentPage].camera
    const pan = cam.pan
    const t = elapsed
    const slowX = paused ? 0 : Math.sin((t / pan.period) * Math.PI * 2 + pan.phase)
    const slowY = paused ? 0 : Math.cos((t / (pan.period * 0.82)) * Math.PI * 2 + pan.phase * 0.7)
    const px = paused ? 0 : pointer.x
    const py = paused ? 0 : pointer.y
    const x = cam.x + slowX * pan.x + px * 18
    const y = cam.y + slowY * pan.y + py * 13
    const rx = cam.rx + py * -2.6 + (paused ? 0 : Math.sin(t * 0.11 + pan.phase) * 0.8)
    const ry = cam.ry + px * 3.2 + (paused ? 0 : Math.cos(t * 0.09 + pan.phase) * 1.0)
    const rz = cam.rz + (paused ? 0 : Math.sin(t * 0.07 + pan.phase) * 0.6)
    planeWrap.style.transform =
      `translate(-50%, -50%) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) ` +
      `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${cam.scale})`
  }

  // ── Resize ───────────────────────────────────────────────────────────────
  function resize() {
    const vw = window.innerWidth
    const vh = window.innerHeight
    // On wide, short viewports cap the width-driven growth so windows and
    // toasts keep a comfortable size relative to the available height.
    const planeW = Math.max(Math.min(vw * 1.55, vh * 2.2), vh * 1.85, 1200)
    planeWrap.style.width = `${Math.round(planeW)}px`
    planeWrap.style.height = `${Math.round(planeW * (PLANE_H / PLANE_W))}px`
    updateCamera(0)
  }

  // ── Main loop ────────────────────────────────────────────────────────────
  let destroyed = false
  function frame(ts) {
    if (destroyed) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000))
    lastTs = ts

    if (closing) {
      closing.time += dt
      const p = clamp01(closing.time / TIMING.out)
      const tick = Math.floor(closing.time * 24)
      if (tick !== closing.tick) {
        closing.tick = tick
        renderTransitionFrame(p, 'out')
      }
      if (closing.time >= TIMING.out) {
        renderTransitionFrame(1, 'out')
        const done = closing.resolve
        closing = null
        rafId = 0
        done()
        return
      }
      rafId = window.requestAnimationFrame(frame)
      return
    }

    if (!paused) elapsed += dt
    if (transition) {
      updateTransition(dt)
    } else if (!paused) {
      pageTime += dt
      if (autoAdvanceEnabled && pageTime >= AUTO_ADVANCE) {
        startTransition((currentPage + 1) % PAGES.length)
      }
    }

    const animTick = Math.floor(pageTime * 12)
    if (animTick !== lastAnimTick || animDirty) {
      lastAnimTick = animTick
      animDirty = false
      renderAnim()
    }

    updateCamera(dt)
    rafId = window.requestAnimationFrame(frame)
  }

  // ── Events ───────────────────────────────────────────────────────────────
  const onPointerMove = (event) => {
    pointer.tx = (event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2
    pointer.ty = (event.clientY / Math.max(1, window.innerHeight) - 0.5) * 2
  }
  const onPointerLeave = () => {
    pointer.tx = 0
    pointer.ty = 0
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerleave', onPointerLeave)
  window.addEventListener('resize', resize)

  // ── Theme observers ──────────────────────────────────────────────────────
  const themeMedia = window.matchMedia('(prefers-color-scheme: dark)')
  const onThemeChange = () => applyTheme()
  const themeObserver = new MutationObserver(onThemeChange)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  themeMedia.addEventListener('change', onThemeChange)

  // ── Boot ─────────────────────────────────────────────────────────────────
  initMaskOrders()
  const initialTheme = resolveTheme()
  activePalette = initialTheme.palette
  scene.dataset.palette = paletteName
  scene.dataset.theme = initialTheme.dark ? 'dark' : 'light'
  scene.style.backgroundColor = activePalette.bg
  setPage(0)
  resize()
  renderAnim()
  if (!reducedMotion) rafId = window.requestAnimationFrame(frame)

  return {
    pixelFadeOut,
    cancelPixelFadeOut,
    destroy() {
      if (destroyed) return
      destroyed = true
      if (rafId) window.cancelAnimationFrame(rafId)
      if (closing) {
        const done = closing.resolve
        closing = null
        done()
      }
      themeObserver.disconnect()
      themeMedia.removeEventListener('change', onThemeChange)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerleave', onPointerLeave)
      window.removeEventListener('resize', resize)
      container.replaceChildren()
    },
  }
}
