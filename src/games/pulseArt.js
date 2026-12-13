// Jumper drawing: rooftops and ledges over a void in four biomes (city, desert, snow, neon; a gate between); the scene pulses to a silent
// beat. Shared by the game and its home demo. World units = tiles (see pulseLogic). The view is VIEW_W tiles wide,
// the player sits `cam` tiles in, and g.cam (world y at the bottom edge) follows you up and down.
import { cssVar } from '../lib/util'
import { BIOMES, BIOME_LEN, BPM, P, PS, biomeAt, windAt } from './pulseLogic'

export const VIEW_W = 20
export const VIEW_H = 9.2
export const CAM = 4.5
const BURST = 0.7 // s the crash burst lasts

// The city's own colors (a scene, not UI), one set per biome (see pulseLogic BIOMES). Far layers sit close to the sky
// color (haze), so the playable roofs stand out. lit = share of lit windows; shape = what the far / near layers are.
const SCENES = [
  {
    // Night city: moon, stars, towers with warm windows.
    skyTop: '#090d20', skyLow: '#3b2b5e', glow: '#f1e7c4', orb: 'moon', stars: true,
    far: '#1f2347', mid: '#2b2f58', midWin: '#e9b862', shape: 'towers',
    body: '#343a52', bodyEdge: '#4f5875', cap: '#a3abc4', win: '#ffcb6b', winOff: '#232839', lit: 0.38,
    slab: '#3d4560', crate: '#8f6b43', crateEdge: '#5c4328', gate: '#ffcb6b',
  },
  {
    // Sunset desert: a big low sun, dunes far back, mesas nearer, sandstone towers with dark openings, blowing sand.
    skyTop: '#2e1a45', skyLow: '#f08a4b', glow: '#ffd27a', orb: 'sun', stars: false,
    far: '#b35f6e', mid: '#7c3e48', midWin: null, shape: 'desert',
    body: '#c4885a', bodyEdge: '#8a5634', cap: '#f6cf98', win: '#3a2216', winOff: '#a96f45', lit: 0.45,
    slab: '#b37b4f', crate: '#7d5a33', crateEdge: '#4e3720', gate: '#ffb347', particles: 'sand',
  },
  {
    // Snow peaks: a pale sun, mountains with snow caps, snow on every roof, falling snow.
    skyTop: '#1a2a4c', skyLow: '#94b9da', glow: '#f4f8ff', orb: 'pale', stars: false,
    far: '#6683a8', mid: '#44607f', midWin: null, shape: 'peaks',
    body: '#4b5e76', bodyEdge: '#7088a3', cap: '#f4f8ff', win: '#ffd88a', winOff: '#35475d', lit: 0.25,
    slab: '#5c7191', crate: '#8f6b43', crateEdge: '#5c4328', gate: '#bfe6ff', particles: 'snow', snowy: true,
  },
  {
    // Neon grid: a striped synth sun, a glowing floor grid, dark towers with neon edges.
    skyTop: '#0b0420', skyLow: '#3d0f57', glow: '#ff5fa2', orb: 'synth', stars: true,
    far: '#24104c', mid: '#170a35', midWin: '#22e6ff', shape: 'towers', grid: true,
    body: '#140b2a', bodyEdge: '#ff3ea5', cap: '#22e6ff', win: '#22e6ff', winOff: '#1f1340', lit: 0.3,
    slab: '#1b1037', crate: '#2b1752', crateEdge: '#ff3ea5', gate: '#22e6ff', neon: true,
  },
]

export function palette() {
  return {
    surface: cssVar('--surface'),
    surface2: cssVar('--surface-2'),
    line: cssVar('--line'),
    text: cssVar('--text'),
    muted: cssVar('--muted'),
    accent: cssVar('--accent'),
    ink: cssVar('--accent-ink'),
    danger: cssVar('--danger'),
    font: cssVar('--font-mono') || 'monospace',
  }
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath()
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

// Stable pseudo-random 0..1 per integer (the skyline never flickers).
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

// Paints one frame on canvas `c` (backing store = its CSS width × device pixels, capped at 2).
// o = { fx (motion on), best (tiles; a marker at your best run), hud (distance, default on), w (view tiles),
// cam (tiles from the left edge to the player; a home cover puts it clear of the tile's faded edge) }.
export function render(c, g, k, o = {}) {
  const w = o.w ?? VIEW_W
  const camX = o.cam ?? CAM
  const fx = o.fx !== false
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = Math.max(1, Math.round(c.clientWidth * dpr))
  const H = Math.max(1, Math.round(c.clientWidth * (VIEW_H / w) * dpr))
  if (c.width !== W || c.height !== H) {
    c.width = W
    c.height = H
  }
  const ctx = c.getContext('2d')
  const s = W / w
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, W, H)
  ctx.setTransform(s, 0, 0, s, 0, 0)
  const left = g.x - camX
  const right = left + w
  const X = (wx) => wx - left
  const Y = (wy) => VIEW_H - (wy - g.cam)
  const label = (text, x, y, size, color, align = 'center') => {
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = `600 ${Math.max(9, size * s)}px ${k.font}`
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(text, x * s, y * s)
    ctx.restore()
  }
  // The beat: 1 on each beat, easing to 0 before the next (none under reduced motion).
  const beat = fx ? Math.pow(1 - (((g.t * BPM) / 60) % 1), 3) : 0

  // The biome you are in sets the whole scene (a gate's flash covers the switch).
  const sc = SCENES[biomeAt(g.x)]
  const tt = fx ? g.t : 0 // time for drifting things (still under reduced motion)

  // Sky: a gradient, then the moon / sun with a soft glow.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H)
  sky.addColorStop(0, sc.skyTop)
  sky.addColorStop(1, sc.skyLow)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, VIEW_H)
  const orbX = w * 0.78
  const orbY = (sc.orb === 'sun' || sc.orb === 'synth' ? 4.6 : 1.9) + Math.max(-1, Math.min(1.5, -g.cam * 0.04))
  const orbR = { moon: 0.7, sun: 1.5, pale: 0.6, synth: 1.7 }[sc.orb]
  const halo = ctx.createRadialGradient(orbX, orbY, orbR * 0.5, orbX, orbY, orbR * 4)
  halo.addColorStop(0, sc.glow + '66')
  halo.addColorStop(1, sc.glow + '00')
  ctx.fillStyle = halo
  ctx.fillRect(orbX - orbR * 4, orbY - orbR * 4, orbR * 8, orbR * 8)
  if (sc.orb === 'synth') {
    // Synth sun: pink to amber, cut by sky-colored stripes that thicken toward the bottom.
    const sg = ctx.createLinearGradient(0, orbY - orbR, 0, orbY + orbR)
    sg.addColorStop(0, '#ffb347')
    sg.addColorStop(1, sc.glow)
    ctx.fillStyle = sg
    ctx.beginPath()
    ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = sc.skyLow
    for (let i = 0; i < 5; i++) ctx.fillRect(orbX - orbR, orbY + 0.15 + i * 0.32, orbR * 2, 0.06 + i * 0.04)
  } else {
    ctx.fillStyle = sc.glow
    ctx.beginPath()
    ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2)
    ctx.fill()
  }

  // Stars that pulse with the beat (night and neon).
  if (sc.stars) {
    ctx.fillStyle = '#ffffff'
    const starX = (g.x * 0.05) % 1.7
    for (let i = -1; i * 1.7 - starX < w + 1; i++) {
      const id = i + Math.floor((g.x * 0.05) / 1.7)
      ctx.globalAlpha = (0.25 + hash(id * 7.7) * 0.45) * (0.75 + beat * 0.25)
      ctx.beginPath()
      ctx.arc(i * 1.7 - starX + hash(id) * 1.2, 0.3 + hash(id * 3.1) * 4.2, 0.03 + hash(id * 5.3) * 0.03 + beat * 0.015, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // Two layers behind (slow = far, hazy; faster = nearer). Drawn across the whole view, so things slide in from the
  // right edge instead of popping up. Towers (city, neon), dunes + mesas (desert), mountains with snow caps (snow).
  const layer = (f, gap, hMin, hMax, color, winColor, seed, kind) => {
    const shift = left * f
    const base = VIEW_H + 0.6 + g.cam * f // sinks a little as you climb
    ctx.fillStyle = color
    if (kind === 'dunes') {
      ctx.beginPath()
      ctx.moveTo(0, VIEW_H + 1)
      for (let x = 0; x <= w + 0.5; x += 0.5) {
        const wx = x + shift
        ctx.lineTo(x, base - hMin - (Math.sin(wx * 0.35 + seed) * 0.5 + 0.5) * (hMax - hMin) * 0.6 - Math.sin(wx * 0.11) * 0.8)
      }
      ctx.lineTo(w + 0.5, VIEW_H + 1)
      ctx.fill()
      return
    }
    for (let i = Math.floor(shift / gap) - 2; i * gap - shift < w + 1; i++) {
      const bx = i * gap - shift + hash(i + seed) * gap * 0.4
      const bw = gap * (0.7 + hash(i * 1.7 + seed) * 0.6)
      const bh = hMin + hash(i * 3.1 + seed) * (hMax - hMin)
      ctx.fillStyle = color
      if (kind === 'peaks' || kind === 'mesas') {
        // Mountain: a triangle (snow cap on top). Mesa: a flat-topped rock.
        const wide = bw * (kind === 'peaks' ? 2.2 : 1.6)
        const cx = bx + bw / 2
        const topW = kind === 'mesas' ? wide * 0.45 : 0
        ctx.beginPath()
        ctx.moveTo(cx - wide / 2, base + 2)
        ctx.lineTo(cx - topW / 2, base - bh)
        ctx.lineTo(cx + topW / 2, base - bh)
        ctx.lineTo(cx + wide / 2, base + 2)
        ctx.fill()
        if (kind === 'peaks') {
          const cap = 0.28
          ctx.fillStyle = '#eef4ff'
          ctx.globalAlpha = 0.85
          ctx.beginPath()
          ctx.moveTo(cx, base - bh)
          ctx.lineTo(cx - (wide / 2) * cap, base - bh + (bh + 2) * cap)
          ctx.lineTo(cx, base - bh + (bh + 2) * cap * 0.7)
          ctx.lineTo(cx + (wide / 2) * cap, base - bh + (bh + 2) * cap)
          ctx.fill()
          ctx.globalAlpha = 1
        }
        continue
      }
      ctx.fillRect(bx, base - bh, bw, bh + 8)
      if (winColor) {
        ctx.fillStyle = winColor
        // Lit or not per building / row / column (never per screen spot: the camera moves).
        for (let wy = base - bh + 0.5, row = 0; wy < VIEW_H; wy += 0.7, row++) {
          for (let wx = bx + 0.3, col = 0; wx < bx + bw - 0.3; wx += 0.6, col++) {
            const lit = hash(i * 31.7 + row * 7.1 + col * 3.3 + seed)
            if (lit > 0.78) {
              ctx.globalAlpha = 0.35 + (lit - 0.78) * 2
              ctx.fillRect(wx, wy, 0.22, 0.28)
            }
          }
        }
        ctx.globalAlpha = 1
      }
    }
  }
  if (sc.shape === 'desert') {
    layer(0.08, 3, 1.2, 3, sc.far, null, 11, 'dunes')
    layer(0.22, 4.5, 1.5, 3.5, sc.mid, null, 53, 'mesas')
  } else if (sc.shape === 'peaks') {
    layer(0.08, 3.4, 3.5, 6.5, sc.far, null, 11, 'peaks')
    layer(0.22, 2.6, 2, 4.2, sc.mid, null, 53, 'peaks')
  } else {
    layer(0.1, 2.6, 2.5, 6.5, sc.far, null, 11, 'towers')
    if (sc.grid) {
      // Neon floor grid, glowing toward the horizon: lines that scroll toward you.
      const hz = VIEW_H - 2.2
      ctx.strokeStyle = sc.bodyEdge
      ctx.lineWidth = 0.04
      ctx.globalAlpha = 0.45 + beat * 0.25
      ctx.beginPath()
      for (let i = 0; i < 7; i++) {
        const f = ((i + ((g.x * 0.6) % 1)) / 7) ** 2
        ctx.moveTo(0, hz + f * 3)
        ctx.lineTo(w, hz + f * 3)
      }
      for (let i = -12; i <= 12; i++) {
        const x0 = w / 2 + i * 1.2 - ((g.x * 0.3) % 1.2)
        ctx.moveTo(w / 2 + (x0 - w / 2) * 0.25, hz)
        ctx.lineTo(x0 + (x0 - w / 2) * 1.5, VIEW_H + 1)
      }
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    layer(0.25, 2.2, 1.5, 5, sc.mid, sc.midWin, 53, 'towers')
  }
  ctx.globalAlpha = 1

  // Biome gates: a tall glowing arch at every BIOME_LEN mark (behind the roofs), the next biome's name on top.
  for (let kx = Math.ceil((left - 2) / BIOME_LEN) * BIOME_LEN; kx < right + 2; kx += BIOME_LEN) {
    if (kx <= 0) continue
    const next = SCENES[biomeAt(kx + 1)]
    const x = X(kx)
    const top = 1.8
    ctx.fillStyle = next.gate
    ctx.globalAlpha = 0.1 + beat * 0.12
    ctx.beginPath()
    ctx.moveTo(x - 1, VIEW_H + 1)
    ctx.lineTo(x - 1, top)
    ctx.arc(x, top, 1, Math.PI, 0)
    ctx.lineTo(x + 1, VIEW_H + 1)
    ctx.fill()
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = next.gate
    ctx.lineWidth = 0.14 + beat * 0.05
    ctx.stroke()
    ctx.globalAlpha = 1
    label(BIOMES[biomeAt(kx + 1)], x, 0.42, 0.4, next.gate)
  }

  // Rooftops (down into the void), ledges, crates, slide bars, spikes.
  const edge = 0.08 + beat * 0.03
  for (const ob of g.obs) {
    if (ob.x > right + 1) break
    if (ob.x + ob.w < left - 1) continue
    const x = X(ob.x)
    const top = Y(ob.y + ob.h)
    if (ob.k === 'roof' || ob.k === 'slab') {
      const roof = ob.k === 'roof'
      const bottom = roof ? VIEW_H + 1 : Y(ob.y)
      ctx.fillStyle = roof ? sc.body : sc.slab
      ctx.fillRect(x, top, ob.w, bottom - top)
      ctx.strokeStyle = sc.bodyEdge
      ctx.lineWidth = sc.neon ? 0.08 : 0.06
      ctx.strokeRect(x + 0.03, top + 0.03, ob.w - 0.06, bottom - top - 0.06)
      if (roof) {
        // Windows: lit or dark, fixed per building / row / column (desert: dark openings in sandstone).
        const id = Math.round(ob.x * 10)
        for (let wy = top + 0.9, row = 0; wy < VIEW_H + 0.5; wy += 1.1, row++) {
          for (let wx = x + 0.55, col = 0; wx < x + ob.w - 0.6; wx += 1.2, col++) {
            const lit = hash(id + row * 13.1 + col * 5.7) < sc.lit
            ctx.fillStyle = lit ? sc.win : sc.winOff
            ctx.globalAlpha = lit ? 0.85 : 1
            ctx.fillRect(wx, wy, 0.45, 0.5)
          }
        }
        ctx.globalAlpha = 1
      } else {
        // Ledge: a darker underside.
        ctx.fillStyle = sc.bodyEdge
        ctx.fillRect(x, bottom - 0.14, ob.w, 0.14)
      }
      // The lit edge you run on (pulses with the beat). Snow: a thick white cap with a few drips. Neon: a glow line.
      ctx.fillStyle = sc.cap
      if (sc.snowy) {
        ctx.fillRect(x - 0.05, top - 0.1, ob.w + 0.1, 0.24)
        for (let d = 0.3; d < ob.w - 0.2; d += 0.9) {
          const len = 0.12 + hash(ob.x * 7 + d) * 0.22
          ctx.fillRect(x + d, top + 0.13, 0.12, len)
        }
      } else if (sc.neon) {
        ctx.globalAlpha = 0.35 + beat * 0.3
        ctx.fillRect(x, top - 0.12, ob.w, 0.3)
        ctx.globalAlpha = 1
        ctx.fillRect(x, top, ob.w, edge)
      } else ctx.fillRect(x, top, ob.w, edge)
    } else if (ob.k === 'box') {
      // Crate: wood, planks crossed.
      const y = top
      ctx.fillStyle = sc.crate
      ctx.fillRect(x, y, ob.w, ob.h)
      ctx.strokeStyle = sc.crateEdge
      ctx.lineWidth = 0.07
      ctx.strokeRect(x + 0.03, y + 0.03, ob.w - 0.06, ob.h - 0.06)
      ctx.beginPath()
      ctx.moveTo(x + 0.1, y + 0.1)
      ctx.lineTo(x + ob.w - 0.1, y + ob.h - 0.1)
      ctx.moveTo(x + ob.w - 0.1, y + 0.1)
      ctx.lineTo(x + 0.1, y + ob.h - 0.1)
      ctx.stroke()
    } else if (ob.k === 'bar') {
      // Slide bar: a hanging beam (cables up out of view) with hazard stripes, so it reads "go under" from far.
      const y = top
      ctx.strokeStyle = k.line
      ctx.lineWidth = 0.05
      ctx.beginPath()
      for (const cx of [x + 0.2, x + ob.w - 0.2]) {
        ctx.moveTo(cx, y)
        ctx.lineTo(cx, -1)
      }
      ctx.stroke()
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, ob.w, ob.h)
      ctx.clip()
      ctx.fillStyle = k.surface2
      ctx.fillRect(x, y, ob.w, ob.h)
      ctx.fillStyle = k.danger
      ctx.globalAlpha = 0.75
      for (let d = -ob.h; d < ob.w + ob.h; d += 0.7) {
        ctx.beginPath()
        ctx.moveTo(x + d, y + ob.h)
        ctx.lineTo(x + d + 0.35, y + ob.h)
        ctx.lineTo(x + d + 0.35 + ob.h, y)
        ctx.lineTo(x + d + ob.h, y)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
      ctx.strokeStyle = k.danger
      ctx.lineWidth = 0.06
      ctx.strokeRect(x + 0.03, y + 0.03, ob.w - 0.06, ob.h - 0.06)
    } else {
      ctx.fillStyle = k.text
      ctx.beginPath()
      ctx.moveTo(x + 0.1, Y(ob.y))
      ctx.lineTo(x + 0.5, Y(ob.y + 0.92))
      ctx.lineTo(x + 0.9, Y(ob.y))
      ctx.closePath()
      ctx.fill()
    }
  }

  // Your best run: a dashed line top to bottom.
  if (o.best > 0 && o.best > left && o.best < right) {
    ctx.strokeStyle = k.accent
    ctx.globalAlpha = 0.6
    ctx.lineWidth = 0.05
    ctx.setLineDash([0.25, 0.2])
    ctx.beginPath()
    ctx.moveTo(X(o.best), 0)
    ctx.lineTo(X(o.best), VIEW_H)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    label('best', X(o.best), 0.4, 0.36, k.accent)
  }

  if (!g.dead) {
    const slide = g.slide > 0
    // How far into the crouch: eased with motion on (squashes down, stands back up), instant under reduced motion.
    const low = fx ? g.low : slide ? 1 : 0
    const h = P + (PS - P) * low
    const cx = X(g.x + P / 2)
    const feet = Y(g.y)
    // Double jump: a ring left in the air under you.
    if (fx && g.djFx > 0) {
      ctx.strokeStyle = k.accent
      ctx.globalAlpha = g.djFx
      ctx.lineWidth = 0.06
      ctx.beginPath()
      ctx.ellipse(cx, feet + 0.15, 0.35 + (1 - g.djFx) * 0.6, 0.12 + (1 - g.djFx) * 0.15, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // Slide: speed streaks behind (fade in / out with the crouch).
    if (low > 0.05 && fx) {
      ctx.fillStyle = k.muted
      ctx.globalAlpha = 0.6 * low
      for (let i = 0; i < 3; i++) ctx.fillRect(cx - P / 2 - 0.35 - i * 0.25, feet - 0.1 - i * 0.12, 0.25 - i * 0.05, 0.05)
      ctx.globalAlpha = 1
    }
    // The player: a lit chip. Squashes on landing, stretches rising, flattens into a slide.
    const land = fx ? g.land : 0
    const rise = fx ? Math.min(1, Math.abs(g.vy) / 17.6) * 0.12 * (1 - low) : 0
    const sx = 1 + land * 0.22 - rise * 0.5
    const sy = 1 - land * 0.25 + rise
    const bw = P + (1.15 - P) * low
    ctx.save()
    ctx.translate(cx, feet)
    ctx.scale(sx, sy)
    ctx.fillStyle = k.accent
    rounded(ctx, -bw / 2, -h, bw, h, 0.18 - 0.04 * low)
    ctx.fill()
    const inner = 0.4 - 0.16 * low + beat * 0.06
    ctx.fillStyle = k.ink
    rounded(ctx, -inner / 2, -h / 2 - inner / 2, inner, inner, 0.07)
    ctx.fill()
    ctx.restore()
  } else if (g.crash) {
    // Crash: the chip bursts into bits and a ring (a grey chip under reduced motion).
    const t = g.dead
    const cx = X(g.crash.x + P / 2)
    const cy = Y(g.crash.y + g.crash.h / 2)
    if (fx && t < BURST) {
      const f = t / BURST
      ctx.strokeStyle = k.accent
      ctx.globalAlpha = Math.max(0, 1 - t / 0.45)
      ctx.lineWidth = 0.07
      ctx.beginPath()
      ctx.arc(cx, cy, 0.5 + t * 4, 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1 - f
      ctx.fillStyle = k.accent
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3
        const v = 5 + (i % 3) * 1.6
        const z = 0.32 * (1 - f * 0.7)
        ctx.fillRect(cx + Math.cos(a) * v * t - z / 2, cy - (Math.sin(a) * v * t - 9 * t * t) - z / 2, z, z)
      }
      ctx.globalAlpha = 1
    } else if (!fx) {
      ctx.fillStyle = k.muted
      rounded(ctx, cx - P / 2, cy - g.crash.h / 2, P, g.crash.h, 0.18)
      ctx.fill()
    }
  }

  // Weather in front: blowing sand (faster in a gust) or falling snow. Drift stops under reduced motion.
  const wrap = (v, m) => ((v % m) + m) % m
  if (sc.particles === 'sand') {
    const wind = windAt(g.x)
    ctx.fillStyle = sc.cap
    for (let i = 0; i < 36; i++) {
      const sp = (7 + hash(i * 5.1) * 6) * wind
      const px = wrap(hash(i) * (w + 4) - tt * sp - g.x * 0.5, w + 4) - 2
      const py = hash(i * 3.3) * VIEW_H
      ctx.globalAlpha = 0.18 + hash(i * 7.7) * 0.25
      ctx.fillRect(px, py, 0.35 + (wind - 1) * 3, 0.04)
    }
    ctx.globalAlpha = 1
  } else if (sc.particles === 'snow') {
    ctx.fillStyle = '#ffffff'
    for (let i = 0; i < 50; i++) {
      const px = wrap(hash(i) * (w + 2) - tt * (0.6 + hash(i * 2.1) * 0.8) - g.x * 0.35, w + 2) - 1
      const py = wrap(hash(i * 3.7) * (VIEW_H + 1) + tt * (0.9 + hash(i * 4.3) * 0.9), VIEW_H + 1) - 0.5
      ctx.globalAlpha = 0.4 + hash(i * 9.1) * 0.45
      ctx.beginPath()
      ctx.arc(px, py, 0.035 + hash(i * 6.2) * 0.05, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  // Through a gate: a flash of the new biome's color covers the switch (none under reduced motion).
  if (fx && g.gate > 0) {
    ctx.fillStyle = sc.gate
    ctx.globalAlpha = g.gate * 0.7
    ctx.fillRect(0, 0, w, VIEW_H)
    ctx.globalAlpha = 1
  }

  if (o.hud !== false) label(`${Math.floor(g.x)} m`, w - 0.3, 0.45, 0.42, k.muted, 'right')
}
