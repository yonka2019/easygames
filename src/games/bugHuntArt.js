import { cssVar } from '../lib/util'
import { BORN, DYING, EYE, FOV, KINDS, MAX_HP, ZAP, castRay, fallOf } from './bugHuntLogic'
import { createGL } from './bugHuntGL'

// Bug hunt drawing, shared by the game and its home preview. `createView` puts the 3D scene (bugHuntGL) on one
// canvas and the HUD on a second one above it. Without WebGL the scene falls back to the flat ray-caster below.
export const VW = 320
export const VH = 200
// Touch jump button (view units), bottom right, clear of the zapper and the health bar. t = touch control scale.
export const jumpPad = (t = 1) => ({ x: VW - 30 * t, y: VH - 40 * t, r: 17 * t })
// Full screen: the touch controls (pad, jump button) keep the size they have on a view ≈ 510 px wide (1.6 CSS px a
// view unit), so a big screen doesn't blow them up. cssW = the view's CSS width.
const TOUCH_PX = 1.6
export const touchScale = (cssW, full) => (full && cssW > 0 ? Math.min(1, (TOUCH_PX * VW) / cssW) : 1)

// Pixel sprites for the fallback: '.' = empty, any other letter = a palette entry. Two frames per bug (legs / wings).
// Crawler: a round beetle seen from the front (domed shell with a seam, head and legs below).
const SHELL = ['...######...', '..###dd###..', '.####dd####.', '.####dd####.']
const CRAWLER = [
  [...SHELL, '#.########.#', '.#.#o##o#.#.', '#..######..#', '...#....#...'],
  [...SHELL, '..########..', '##.#o##o#.##', '...######...', '..#......#..'],
]
const FLYER = [
  ['ww........ww', '.www.##.www.', '..wwo##oww..', '....####....', '...#....#...'],
  ['............', '..ww.##.ww..', 'wwwwo##owwww', '....####....', '...#....#...'],
]
// Tank: a stag beetle, two big jaws curling in over a wide shell.
const TANK_TOP = [
  '.###......###.',
  '##..#....#..##',
  '#............#',
  '##..######..##',
  '.############.',
  '.###o####o###.',
  '######dd######',
  '#.####dd####.#',
  '#..###dd###..#',
  '...########...',
]
const TANK = [
  [...TANK_TOP, '...##....##...', '..##......##..'],
  [...TANK_TOP, '..##......##..', '.##........##.'],
]
const FRAMES = { crawler: CRAWLER, flyer: FLYER, tank: TANK }
const PACK = ['..ooo..', '..ooo..', 'ooooooo', 'ooooooo', 'ooooooo', '..ooo..', '..ooo..']
const KEY = ['...o...', '..ooo..', '.ooooo.', 'ooooooo', '.ooooo.', '..ooo..', '...o...']
const GOLD = [240, 190, 70] // maze keys (same as the 3D view)
const GATE = ['..oooo..', '.oooooo.', 'ooiiiioo', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio', 'oiiiiiio']
// The zapper: two prongs, the bolt jumps from between them.
const ZAPPER = [
  '..o.......o..',
  '..l.......l..',
  '..l.......l..',
  '..##.....##..',
  '...##...##...',
  '...#######...',
  '....#ddd#....',
  '....#####....',
  '...##ddd##...',
  '...#######...',
  '..#########..',
  '..#########..',
]
const ZPX = 5 // zapper pixel size
const TANK_VIOLET = [143, 111, 224]

const rgb = (hex) => {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? [...h].map((ch) => ch + ch).join('') : h
  const n = parseInt(full, 16)
  return full.length === 6 && !Number.isNaN(n) ? [n >> 16, (n >> 8) & 255, n & 255] : [128, 128, 128]
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`

// Theme colors as [r, g, b]. Everything fades to the page background with distance, so both themes work.
export function palette() {
  const v = (name) => rgb(cssVar(name))
  const bg = v('--bg')
  const line = v('--line')
  const muted = v('--muted')
  const accent = v('--accent')
  const wall = mix(line, muted, 0.5)
  return {
    bg,
    line,
    muted,
    accent,
    text: v('--text'),
    danger: v('--danger'),
    ceil: v('--surface'),
    floor: mix(v('--surface-2'), line, 0.6),
    wall,
    wall2: mix(wall, accent, 0.16),
    font: cssVar('--font-mono') || 'monospace',
  }
}

function drawRows(ctx, rows, x, y, pw, ph, pal) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '.') continue
      ctx.fillStyle = pal[row[c]]
      // +0.4 overlap hides hairline seams between pixels when the canvas is scaled.
      ctx.fillRect(x + c * pw, y + r * ph, pw + 0.4, ph + 0.4)
    }
  }
}

// Fallback scene: one ray per column, flat shaded walls, pixel sprites. Looking up / down shifts the horizon.
// o = { vw, vh, zbuf (Float32Array ≥ vw), fx (motion on) }.
function drawWorld(ctx, g, k, o) {
  const { vw, vh, zbuf, fx } = o
  const cols = vw
  const focal = vw / 2 / FOV
  const p = g.p
  const mid = vh / 2 + Math.tan(p.pitch || 0) * focal
  const stand = EYE + (p.z || 0) // eye height (a jump lifts it, death drops it to the floor)
  const ez = stand + (0.13 - stand) * (fx ? fallOf(g) : 0)
  const dx = Math.cos(p.a)
  const dy = Math.sin(p.a)

  const top = Math.max(1, mid)
  let gr = ctx.createLinearGradient(0, 0, 0, top)
  gr.addColorStop(0, css(k.ceil))
  gr.addColorStop(1, css(k.bg))
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, vw, top)
  gr = ctx.createLinearGradient(0, mid, 0, Math.max(mid + 1, vh))
  gr.addColorStop(0, css(k.bg))
  gr.addColorStop(1, css(k.floor))
  ctx.fillStyle = gr
  ctx.fillRect(0, mid, vw, Math.max(0, vh - mid))

  const cw = vw / cols
  for (let i = 0; i < cols; i++) {
    const cam = (2 * (i + 0.5)) / cols - 1
    const h = castRay(g.map, p.x, p.y, dx - dy * FOV * cam, dy + dx * FOV * cam)
    const d = Math.max(h.d, 0.05)
    zbuf[i] = d
    const lh = focal / d
    const y = mid - lh * (1 - ez)
    const fog = Math.min(0.88, d / 11)
    let base = h.kind === 2 ? k.wall2 : k.wall
    if (h.side) base = mix(base, k.bg, 0.24)
    const seam = h.u < 0.035 || h.u > 0.965
    ctx.fillStyle = css(mix(seam ? mix(base, k.bg, 0.45) : base, k.bg, fog))
    ctx.fillRect(i * cw, y, cw + 0.5, lh)
    ctx.fillStyle = css(mix(mix(base, k.bg, 0.4), k.bg, fog))
    ctx.fillRect(i * cw, y + lh * 0.9, cw + 0.5, lh * 0.1)
    if (h.kind === 2 && !seam) {
      ctx.fillStyle = css(mix(k.accent, k.bg, Math.min(0.92, fog + 0.45)))
      ctx.fillRect(i * cw, y + lh * 0.47, cw + 0.5, lh * 0.04)
    }
  }

  // Sprites: bugs, health packs, the exit gate. Far to near, clipped per sprite column against the wall depths.
  const list = []
  const add = (x, y, s) => {
    const rx = x - p.x
    const ry = y - p.y
    s.depth = rx * dx + ry * dy
    if (s.depth < 0.3) return // beside or behind the camera
    s.side = ry * dx - rx * dy
    list.push(s)
  }
  for (const b of g.bugs) {
    if (b.dead && !fx) continue
    const kind = KINDS[b.kind]
    const grow = fx ? Math.min(1, b.born / BORN) : 1
    const fade = b.dead ? 1 - b.dead / DYING : 1
    const size = 1 + (fx ? b.bite * 0.18 : 0)
    add(b.x, b.y, {
      rows: FRAMES[b.kind][fx && b.awake && !b.dead ? Math.floor(b.ph * (b.kind === 'flyer' ? 14 : 7)) % 2 : 0],
      w: kind.w * size,
      h: kind.h * size * grow * (2 - grow) * fade,
      z: kind.z * grow + (b.kind === 'flyer' && fx ? Math.sin(b.ph * 5) * 0.05 : 0),
      alpha: fade,
      body: b.hit > 0 ? k.accent : b.kind === 'crawler' ? k.text : b.kind === 'flyer' ? k.danger : TANK_VIOLET,
      eye: b.kind === 'crawler' ? k.danger : b.kind === 'flyer' ? k.bg : k.text,
      wing: k.muted,
    })
  }
  for (const it of g.items) add(it.x, it.y, { rows: PACK, w: 0.26, h: 0.26, z: 0.1 + (fx ? Math.sin(it.ph * 3) * 0.04 : 0), alpha: 1, body: k.accent, eye: k.accent })
  for (const key of g.keys || []) add(key.x, key.y, { rows: KEY, w: 0.24, h: 0.24, z: 0.26 + (fx ? Math.sin(key.ph * 2.6) * 0.05 : 0), alpha: 1, body: GOLD, eye: GOLD })
  if (g.exit) {
    const gc = mix(k.muted, k.accent, g.gateK ?? 1) // locked = dim, lights up when the last key is in
    add(g.exit.x, g.exit.y, { rows: GATE, w: 0.56, h: 0.86, z: 0, alpha: 1, body: gc, eye: gc, gate: fx ? 0.3 + Math.sin(g.t * 4) * 0.12 : 0.3 })
  }
  list.sort((a, b) => b.depth - a.depth)
  for (const s of list) {
    const wpx = (focal * s.w) / s.depth
    const hpx = (focal * s.h) / s.depth
    const n = s.rows[0].length
    const pw = wpx / n
    const ph = hpx / s.rows.length
    const x0 = vw / 2 + (focal * s.side) / s.depth - wpx / 2
    const y0 = mid + (focal * (ez - s.z)) / s.depth - hpx
    const fog = Math.min(0.7, s.depth / 13)
    const pal = {
      '#': css(mix(s.body, k.bg, fog)),
      d: css(mix(s.body, k.bg, fog + (1 - fog) * 0.4)),
      o: css(mix(s.eye, k.bg, fog)),
      w: css(mix(s.wing ?? s.body, k.bg, fog)),
      i: css(s.body, s.gate ?? 0),
    }
    ctx.globalAlpha = s.alpha
    for (let c = 0; c < n; c++) {
      const sx = x0 + c * pw
      if (sx + pw < 0 || sx > vw) continue
      const zi = Math.min(cols - 1, Math.max(0, Math.floor(((sx + pw / 2) / vw) * cols)))
      if (zbuf[zi] < s.depth) continue
      for (let r = 0; r < s.rows.length; r++) {
        const ch = s.rows[r][c]
        if (ch === '.') continue
        ctx.fillStyle = pal[ch]
        ctx.fillRect(sx, y0 + r * ph, pw + 0.4, ph + 0.4)
      }
    }
    ctx.globalAlpha = 1
  }
}

// HUD layer: crosshair, hit / heal edge flash, health, minimap, touch pad.
// o = { vw, vh, fx, stick (touch pad, view units), jump (touch jump button: null or 0..1 pressed), ts (touch control scale),
// weapon (also draw the flat zapper + bolt: fallback only) }.
function drawHud(ctx, g, k, o) {
  const { vw, vh, fx } = o
  const mid = vh / 2
  const p = g.p

  if (o.weapon) {
    const focal = vw / 2 / FOV
    const zw = ZAPPER[0].length * ZPX
    const zh = ZAPPER.length * ZPX
    const zx = vw / 2 - zw / 2 + (fx ? Math.sin(g.walk * 9) * 3 : 0)
    const zy = vh - zh + 4 + (fx ? Math.abs(Math.cos(g.walk * 9)) * 3 + g.kick * 7 + fallOf(g) * 45 : 0) // drops on death
    const tipX = zx + zw / 2
    const tipY = zy + ZPX
    if (g.zap && fx) {
      const ty = mid + Math.tan(p.pitch || 0) * focal + (focal * (EYE + (p.z || 0) - g.zap.z)) / Math.max(0.3, g.zap.d)
      ctx.strokeStyle = css(k.accent, Math.min(1, (g.zap.t / ZAP) * 1.4))
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(tipX, tipY)
      for (let i = 1; i < 6; i++) {
        const f = i / 6
        ctx.lineTo(tipX + (vw / 2 - tipX) * f + (Math.random() - 0.5) * 9 * (1 - f), tipY + (ty - tipY) * f + (Math.random() - 0.5) * 5 * (1 - f))
      }
      ctx.lineTo(vw / 2, ty)
      ctx.stroke()
    }
    if (g.flash > 0 && fx) {
      const glow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 26)
      glow.addColorStop(0, css(k.accent, g.flash * 0.75))
      glow.addColorStop(1, css(k.accent, 0))
      ctx.fillStyle = glow
      ctx.fillRect(tipX - 26, tipY - 26, 52, 52)
    }
    drawRows(ctx, ZAPPER, zx, zy, ZPX, ZPX, { '#': css(k.muted), d: css(k.line), l: css(k.text), o: css(k.accent) })
  }

  // Crosshair: turns accent over a bug, opens a little on a shot. A dark rim keeps it readable on bright walls.
  // Reduced motion: no opening; while the zapper recharges after a shot the crosshair sits wider and lit (a still cue).
  const shot = !fx && g.cool > 0.06
  const gap = 3 + (fx ? g.kick * 3 : shot ? 2 : 0)
  const bars = [[vw / 2 - gap - 4, mid - 0.5, 4, 1], [vw / 2 + gap, mid - 0.5, 4, 1], [vw / 2 - 0.5, mid - gap - 4, 1, 4], [vw / 2 - 0.5, mid + gap, 1, 4]]
  if (g.over !== 'dead') {
    ctx.fillStyle = css(k.bg, 0.5)
    for (const [x, y, w, h] of bars) ctx.fillRect(x - 0.3, y - 0.3, w + 0.6, h + 0.6)
    ctx.fillStyle = g.aim || shot ? css(k.accent) : css(k.text, 0.9)
    for (const [x, y, w, h] of bars) ctx.fillRect(x, y, w, h)
  }

  // Bitten = red edge, health pack = green edge. Both fade out; under reduced motion they show still for a moment.
  const edge = (color, a) => {
    const v = ctx.createRadialGradient(vw / 2, mid, vh * 0.35, vw / 2, mid, vw * 0.62)
    v.addColorStop(0, css(color, 0))
    v.addColorStop(1, css(color, a))
    ctx.fillStyle = v
    ctx.fillRect(0, 0, vw, vh)
  }
  if (g.hurt > 0 && (fx || g.hurt > 0.5)) edge(k.danger, fx ? g.hurt * 0.6 : 0.35)
  if (g.heal > 0 && (fx || g.heal > 0.5)) edge(k.accent, fx ? g.heal * 0.35 : 0.25)
  if (g.keyFx > 0 && (fx || g.keyFx > 0.5)) edge(GOLD, fx ? g.keyFx * 0.4 : 0.3) // a key grabbed: gold edge

  if (o.bare) return

  // Health bar.
  const low = g.hp <= 30
  ctx.fillStyle = css(k.bg, 0.6)
  ctx.fillRect(8, vh - 15, 74, 8)
  ctx.fillStyle = css(low ? k.danger : k.accent)
  ctx.fillRect(9, vh - 14, 72 * (g.hp / MAX_HP), 6)
  ctx.font = `600 9px ${k.font}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = css(k.bg, 0.6)
  ctx.fillText(String(Math.ceil(g.hp)), 87.6, vh - 7.4)
  ctx.fillStyle = css(low ? k.danger : k.text)
  ctx.fillText(String(Math.ceil(g.hp)), 87, vh - 8)

  // Minimap (maze): only what the player has had in view so far.
  if (g.exit) {
    const { w, h, m } = g.map
    const c = w > 33 ? 1.5 : w > 21 ? 2 : 3 // big mazes (later levels) get a smaller minimap
    ctx.fillStyle = css(k.bg, 0.6)
    ctx.fillRect(7, 7, w * c + 2, h * c + 2)
    ctx.fillStyle = css(k.muted, 0.8)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g.seen[y * w + x] && m[y * w + x]) ctx.fillRect(8 + x * c, 8 + y * c, c, c)
    // Keys (gold) and the gate (dim while locked) once seen; a dot a little bigger than a cell, so they read.
    const mark = (x, y, color) => {
      if (!g.seen[Math.floor(y) * w + Math.floor(x)]) return
      ctx.fillStyle = css(color)
      ctx.fillRect(8 + Math.floor(x) * c - 0.5, 8 + Math.floor(y) * c - 0.5, c + 1, c + 1)
    }
    for (const key of g.keys || []) mark(key.x, key.y, GOLD)
    mark(g.exit.x, g.exit.y, mix(k.muted, k.accent, g.gateK ?? 1))
    ctx.fillStyle = css(k.text)
    ctx.fillRect(8 + p.x * c - 1.5, 8 + p.y * c - 1.5, 3, 3)
    ctx.fillRect(8 + (p.x + Math.cos(p.a) * 0.9) * c - 0.75, 8 + (p.y + Math.sin(p.a) * 0.9) * c - 0.75, 1.5, 1.5)
  }

  // Touch pad: ring where the thumb landed, knob where it is now. ts = touch control scale (smaller in full screen).
  const ts = o.ts ?? 1
  if (o.stick) {
    ctx.strokeStyle = css(k.text, 0.35)
    ctx.lineWidth = ts
    ctx.beginPath()
    ctx.arc(o.stick.x0, o.stick.y0, 16 * ts, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = css(k.text, 0.4)
    ctx.beginPath()
    ctx.arc(o.stick.x0 + o.stick.dx * 16 * ts, o.stick.y0 + o.stick.dy * 16 * ts, 6 * ts, 0, Math.PI * 2)
    ctx.fill()
  }

  // Death: a red edge, then the view fades to dark (the fall itself is the camera's; g.die = s since the bite).
  if (g.over === 'dead' && fx && g.die) {
    edge(k.danger, 0.75)
    ctx.fillStyle = css(k.bg, Math.min(1, Math.max(0, (g.die - 0.45) / 0.55)) * 0.85)
    ctx.fillRect(0, 0, vw, vh)
  }

  // Touch jump button (o.jump: null = hidden, 0..1 = how pressed, eased): an up chevron that lights while held.
  if (o.jump != null) {
    const { x, y, r } = jumpPad(1)
    const on = o.jump
    const rr = r * (1 - on * 0.08)
    // Drawn at scale 1 around the corner-scaled centre.
    ctx.save()
    ctx.translate(VW - (VW - x) * ts, VH - (VH - y) * ts)
    ctx.scale(ts, ts)
    ctx.translate(-x, -y)
    ctx.fillStyle = on > 0.02 ? css(mix(k.bg, k.accent, on * 0.35), 0.5 + on * 0.2) : css(k.bg, 0.5)
    ctx.beginPath()
    ctx.arc(x, y, rr, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = css(mix(k.text, k.accent, on), 0.45 + on * 0.5)
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(x - 6, y + 3)
    ctx.lineTo(x, y - 3.5)
    ctx.lineTo(x + 6, y + 3)
    ctx.stroke()
    ctx.lineCap = 'butt'
    ctx.restore()
  }
}

// Marks the cells in view (a fan of rays across the screen) for the maze minimap.
function look(g) {
  const p = g.p
  const dx = Math.cos(p.a)
  const dy = Math.sin(p.a)
  for (let i = 0; i <= 32; i++) {
    const cam = i / 16 - 1
    castRay(g.map, p.x, p.y, dx - dy * FOV * cam, dy + dx * FOV * cam, g.seen)
  }
}

// Widest side view of a home cover: tan(40°), an 80° view (the game's own is 67°). Wider reads small and far.
const WIDE_MAX = Math.tan((40 * Math.PI) / 180)

// A view on two stacked canvases: `scene` (3D, or the flat fallback) and `hud` above it. Both are sized to the
// scene's width × the vw : vh ratio. draw(g, colors, { fx, cam (camera motion 0..1), stick, jump }) paints one frame.
// wide = a home cover: the game's vertical lens up to an 80° side view (then it crops top and bottom), no health bar.
// A lost 3D context (or one that failed to start) paints the flat view on the HUD canvas until the 3D comes back.
export function createView(scene, hud, { vw = VW, vh = VH, wide = false } = {}) {
  const gl = createGL(scene)
  const flat = gl ? null : scene.getContext('2d')
  const top = hud.getContext('2d')
  const zbuf = new Float32Array(vw)
  const tv = wide ? Math.min(FOV / (VW / VH), WIDE_MAX / (vw / vh)) : 0
  let warned = false
  // Backing store = CSS size × device pixels (capped at 2: enough for a sharp view, half the fill work on 3× phones).
  const fit = (c) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.max(1, Math.round(scene.clientWidth * dpr))
    const h = Math.max(1, Math.round(scene.clientWidth * (vh / vw) * dpr))
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    return w / vw
  }
  return {
    gl: !!gl,
    draw(g, k, o = {}) {
      const fx = o.fx !== false
      if (g.exit) look(g)
      const live = !!gl?.live
      if (gl && !live && !warned) {
        warned = true
        console.warn('Bug hunt: 3D view lost, showing the flat view.')
      }
      let s = fit(scene)
      if (live) gl.render(g, k, { fx, cam: o.cam, aspect: vw / vh, tv })
      else if (flat) {
        flat.setTransform(s, 0, 0, s, 0, 0)
        drawWorld(flat, g, k, { vw, vh, zbuf, fx })
      }
      s = fit(hud)
      top.setTransform(1, 0, 0, 1, 0, 0)
      top.clearRect(0, 0, hud.width, hud.height)
      top.setTransform(s, 0, 0, s, 0, 0)
      if (gl && !live) drawWorld(top, g, k, { vw, vh, zbuf, fx })
      drawHud(top, g, k, { vw, vh, fx, stick: o.stick, jump: o.jump, ts: o.ts, weapon: !live, bare: wide })
    },
    dispose() {
      gl?.dispose()
    },
  }
}
