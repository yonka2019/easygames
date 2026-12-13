// Jumper rules: an endless 2D parkour runner over a void. Pure (no DOM): the game, its home demo and Node checks
// share it. Units = tiles; x grows along the run, y grows up. You run by yourself: jump, double jump in the air, slide
// under low bars. Rooftops and ledges sit at many heights with gaps between; a fall into the void ends the run.
// Physics runs in fixed STEP sub-steps, so a jump is the same on every screen and the autopilot's plans replay exactly.

export const P = 0.9 // player width and standing height
export const PS = 0.45 // sliding height
export const STEP = 1 / 240
export const TICK = 8 // sub-steps per autopilot decision (1/30 s)
export const BPM = 120 // the silent beat the scene pulses to
const GRAV = 70
const JUMP_V = 17.6 // ≈ 2.2 tiles up, ≈ 0.5 s in the air
const JUMP2_V = 15 // double jump: ≈ 1.6 more
const FAST_FALL = 2.2 // gravity × while ↓ is held in the air
const BUF = 0.1 // s a press waits for the ground
const COYOTE = 0.08 // s a jump still works after running off an edge
const SLIDE_T = 0.025 // you slide while ↓ is held; a tap between two frames still counts (standing up is not delayed)
const FALL_MAX = 30
const SNAP = 0.25 // a ledge this little above your feet still takes you (a quick mantle)
const DROP = 2.5 // this far below the lowest ledge around = gone (into the void)
const AHEAD = 44 // tiles laid out ahead of the player
const WIDEST = 26 // widest thing (the first rooftop) for the near-x search
const RUNWAY = 14 // first rooftop, ahead of the start
export const CAM_LOW = 2.6 // the camera keeps your ground this far above the bottom edge

// Speed (tiles / s) grows with the distance: 8 → 12 over the first 1600 tiles.
export const baseSpeed = (x) => 8 + Math.min(4, Math.max(0, x) / 400)

// Biomes: a new one every BIOME_LEN tiles (a gate marks the change), then they loop. Each has one twist:
// city none · desert wind gusts (speed ±12%) · snow icy roofs (a skid forward after landing) · neon low gravity.
export const BIOME_LEN = 150
export const BIOMES = ['Night city', 'Sunset desert', 'Snow peaks', 'Neon grid']
export const biomeAt = (x) => Math.floor(Math.max(0, x) / BIOME_LEN) % BIOMES.length
const WIND = 0.12
const SKID = 0.25 // snow: speed × (1 + SKID) right after a landing, fading over 0.5 s
const LOW_G = 0.72 // neon: gravity ×
// Wind speed factor at x (1 outside the desert): gusts that rise and fall over ≈ 37 tiles.
export const windAt = (x) => (biomeAt(x) === 1 ? 1 + WIND * Math.sin((x / 37) * Math.PI * 2) : 1)
const gravAt = (x) => GRAV * (biomeAt(x) === 3 ? LOW_G : 1)

// Seeded random (Node checks replay the same world).
export function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// start = where the run begins (the home demo starts further in, where gaps and bars already show up).
export function newRun(rnd = Math.random, start = 0) {
  const g = {
    rnd,
    t: 0,
    x: start,
    y: 0,
    vy: 0,
    ground: true,
    gy: 0, // top of the last ground you stood on
    dj: true, // double jump ready
    djFx: 0, // 1 → 0 after a double jump (ring)
    slide: 0, // s of slide left
    prev: false, // jump held last sub-step (a press = a fresh hold)
    buf: 0,
    sbuf: 0, // a ↓ tap in the air slides on landing
    coy: 0,
    dead: 0, // s since the crash (0 = alive)
    land: 0, // 1 → 0 after a landing (squash)
    low: 0, // 0 standing → 1 sliding, eased (drawing only: the box itself switches at once)
    skid: 0, // snow: 1 → 0 after a landing (speed boost)
    gate: 0, // 1 → 0 after passing a biome gate (the flash)
    acc: 0,
    cam: -CAM_LOW, // world y at the bottom edge of the view (eased; drawing only)
    // Solids { k: 'roof' | 'slab' | 'box' | 'bar', x, y, w, h } and spikes { k: 'spike', x, y, w: 1, h: 1 }, sorted by x.
    obs: [{ k: 'roof', x: start - 12, y: -40, w: RUNWAY + 12, h: 40 }],
    genX: start + RUNWAY,
    genH: 0,
  }
  extend(g)
  return g
}

export const distance = (g) => Math.floor(g.x)
export const sliding = (g) => g.slide > 0
const height = (g) => (g.slide > 0 ? PS : P)

// First index of the sorted list that may overlap x0 (binary search; walk on while list[i].x <= x1). No arrays made:
// this runs every sub-step, thousands of times per autopilot plan.
function first(list, x0) {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (list[m].x < x0 - WIDEST) lo = m + 1
    else hi = m
  }
  return lo
}

function overlaps(o, x, y, w, h) {
  return o.x < x + w && o.x + o.w > x && o.y < y + h && o.y + o.h > y
}

// Something solid over a standing box here (stops you standing up under a bar).
function roofed(g) {
  const list = g.obs
  for (let i = first(list, g.x); i < list.length && list[i].x <= g.x + P; i++) {
    const o = list[i]
    if (o.k !== 'spike' && overlaps(o, g.x, g.y + PS, P, P - PS)) return true
  }
  return false
}

function land(g, y) {
  if (g.vy < -6) {
    g.land = Math.min(1, -g.vy / JUMP_V)
    if (biomeAt(g.x) === 2) g.skid = 1 // snow: icy roofs skid you forward
  }
  g.y = y
  g.vy = 0
  g.ground = true
  g.gy = y
  g.dj = true
}

function die(g) {
  g.dead = 1e-6
  g.crash = { x: g.x, y: g.y, h: height(g) }
}

// A spike's sharp part: narrower and lower than its tile, so a near miss is a miss.
function spiked(o, g, h) {
  return o.x + 0.32 < g.x + P - 0.05 && o.x + 0.68 > g.x + 0.05 && o.y < g.y + h - 0.05 && o.y + 0.55 > g.y + 0.05
}

function collide(g, py) {
  const h = height(g)
  const list = g.obs
  for (let i = first(list, g.x); i < list.length && list[i].x <= g.x + P; i++) {
    const o = list[i]
    if (!overlaps(o, g.x, g.y, P, h)) continue
    if (o.k === 'spike') {
      if (spiked(o, g, h)) return die(g)
      continue
    }
    const top = o.y + o.h
    // Feet were above its top: land on it. Head was under its underside: bump (no harm). Else a wall: crash.
    if (g.vy <= 0 && py >= top - SNAP) land(g, top)
    else if (g.vy > 0 && py + h <= o.y + 0.02) {
      g.y = o.y - h
      g.vy = 0
    } else return die(g)
  }
  // Gone: fallen well below every ledge around (not below your last footing: a long drop onto a ledge you can
  // see is fine, even from the top of a slide bar).
  let low = Infinity
  for (let i = first(list, g.x - 4); i < list.length && list[i].x <= g.x + 14; i++) {
    const o = list[i]
    if (o.k !== 'spike' && o.k !== 'bar') low = Math.min(low, o.y + o.h)
  }
  if (g.y < (low === Infinity ? g.gy : low) - DROP) die(g)
}

// One fixed sub-step. hold = jump held (a fresh hold = a press), down = ↓ held.
export function substep(g, hold, down) {
  if (g.dead) return
  const h = STEP
  g.t += h
  const zone = Math.floor(g.x / BIOME_LEN)
  g.x += baseSpeed(g.x) * windAt(g.x) * (1 + SKID * g.skid) * h
  if (Math.floor(g.x / BIOME_LEN) > zone) g.gate = 1 // through a biome gate
  g.skid = Math.max(0, g.skid - h * 2)
  g.gate = Math.max(0, g.gate - h * 2.5)
  const press = hold && !g.prev
  g.prev = hold
  g.buf = press ? BUF : Math.max(0, g.buf - h)
  g.coy = g.ground ? COYOTE : Math.max(0, g.coy - h)
  // Slide: ↓ on the ground (or a ↓ tap just before landing). Under a bar it lasts until there is room to stand.
  if ((down || g.sbuf > 0) && g.ground) {
    g.slide = SLIDE_T
    g.sbuf = 0
  } else {
    g.sbuf = Math.max(0, g.sbuf - h)
    const was = g.slide > 0
    g.slide = Math.max(0, g.slide - h)
    if (was && g.slide === 0 && g.ground && roofed(g)) g.slide = h * 2
  }
  // Jump from the ground (or just off an edge), else a press in the air = the double jump.
  if (g.coy > 0 && g.vy <= 0 && (g.buf > 0 || hold) && !(g.slide > 0 && roofed(g))) {
    g.vy = JUMP_V
    g.coy = 0
    g.buf = 0
    g.slide = 0
  } else if (press && !g.ground && g.coy === 0 && g.dj) {
    g.vy = JUMP2_V
    g.dj = false
    g.djFx = 1
    g.buf = 0
  }
  const fall = down && !g.ground && g.vy < 6 ? FAST_FALL : 1
  g.vy = Math.max(-FALL_MAX, g.vy - gravAt(g.x) * fall * h)
  const py = g.y
  g.y += g.vy * h
  g.ground = false
  collide(g, py)
  g.land = Math.max(0, g.land - h * 6)
  g.djFx = Math.max(0, g.djFx - h * 3)
  g.low += ((g.slide > 0 ? 1 : 0) - g.low) * Math.min(1, h * 32) // ≈ 0.07 s down / up: quick, still seen
}

// One frame of the game. inp = { hold, down, press / downPress (a fresh press this frame: a tap between two
// frames still counts) }.
export function step(g, inp, dt) {
  if (inp.press) g.prev = false
  if (inp.downPress) g.sbuf = BUF * 2
  if (g.dead) {
    g.dead += dt
    return
  }
  g.acc += dt
  let first = inp.press
  while (g.acc >= STEP && !g.dead) {
    g.acc -= STEP
    substep(g, inp.hold || first, inp.down)
    first = false
  }
  follow(g, dt)
  extend(g)
  prune(g)
}

// Camera: keeps your ground CAM_LOW above the bottom edge, follows a fall; eased. Drawing only.
export function follow(g, dt) {
  if (g.dead) return
  const target = Math.min(g.gy, g.y) - CAM_LOW
  g.cam += (target - g.cam) * Math.min(1, dt * 4)
}

// Forget what is far behind (indexes are searched, never kept).
export function prune(g) {
  let n = 0
  while (n < g.obs.length && g.obs[n].x + g.obs[n].w < g.x - 30) n++
  if (n > 40) g.obs.splice(0, n)
}

// ---------- The map, laid out ahead of the player ----------

// Air time of a jump that lands dh higher (0 if it can't): single, and with the double jump at the top.
function airSingle(dh, G = GRAV) {
  const d = JUMP_V * JUMP_V - 2 * G * dh
  return d < 0 ? 0 : (JUMP_V + Math.sqrt(d)) / G
}
function airDouble(dh, G = GRAV) {
  const d = JUMP2_V * JUMP2_V + 2 * G * ((JUMP_V * JUMP_V) / (2 * G) - dh)
  return d < 0 ? 0 : JUMP_V / G + (JUMP2_V + Math.sqrt(d)) / G
}

export function extend(g) {
  while (g.genX < g.x + AHEAD) platform(g)
}

// The next rooftop or ledge: a gap and a height change your jump can make (some need the double jump), then maybe
// spikes, a slide bar or a crate on top. Gaps and the share of hard ones grow with the distance.
function platform(g) {
  const r = g.rnd
  const d = g.genX
  // Sized for the biome here and just ahead (a gap may cross a gate): the desert's slowest gust, the harder gravity.
  const s = baseSpeed(d) * (biomeAt(d) === 1 || biomeAt(d + 16) === 1 ? 1 - WIND : 1)
  const G = Math.max(gravAt(d), gravAt(d + 16))
  const dbl = d > 100 && r() < 0.25
  let dh = dbl ? -0.5 + r() * 3.3 : r() < 0.55 ? -r() * 3.5 : r() * 1.8
  if (g.genH + dh > 9) dh = -Math.abs(dh)
  if (g.genH + dh < 0) dh = Math.min(Math.abs(dh), dbl ? 3.2 : 1.8)
  const reach = s * (dbl ? airDouble(dh, G) * 0.75 : airSingle(dh, G) * 0.8) - P
  const lo = Math.min(reach, d < 80 ? 1.2 : dbl ? 3 : 1.6)
  const hi = Math.max(lo, Math.min(reach, 2.5 + d / 150))
  const x = g.genX + lo + r() * (hi - lo)
  const top = g.genH + dh
  const L = 5 + Math.floor(r() * 7)
  g.obs.push(r() < 0.65 ? { k: 'roof', x, y: top - 40, w: L, h: 40 } : { k: 'slab', x, y: top - 0.6, w: L, h: 0.6 })
  if (L >= 6 && d > 40 && r() < 0.6) {
    const pool = d > 90 ? ['spike', 'spike', 'bar', 'bar', 'box'] : ['spike', 'box']
    const what = pool[Math.floor(r() * pool.length)]
    const at = x + Math.max(2.5, Math.floor(L * 0.45))
    if (what === 'spike') {
      const n = L >= 8 && r() < 0.5 ? 2 : 1
      for (let j = 0; j < n; j++) g.obs.push({ k: 'spike', x: at + j, y: top, w: 1, h: 1 })
    } else if (what === 'bar') {
      // Too tall to jump over (taller in the neon: low gravity jumps higher).
      g.obs.push({ k: 'bar', x: at, y: top + 0.6, w: 1 + Math.floor(r() * 2), h: biomeAt(at) === 3 ? 3.6 : 2.6 })
    } else g.obs.push({ k: 'box', x: at, y: top, w: 2, h: 1 })
  }
  g.genX = x + L
  g.genH = top
}

// ---------- Autopilot (home demo; Node checks prove every layout can be cleared) ----------

const MOVES = [
  [false, false],
  [true, false],
  [false, true],
]
// State merge grain (y in 1/q tiles, vy in 10/q): 4 keeps plans ≈ 1 ms (26 ms worst) and still finds the paths.
// A found path is exact either way (merging only drops look-alike branches); a check can try a finer grain.
export const PLAN = { q: 4 }
let Q = 4

// Depth-first over run / jump / slide per tick (1/30 s), plain running tried first, near-equal states visited once:
// returns the moves ([hold, down] per tick) of the first path still alive `ticks` ahead, or null if none is.
// budget = most moves to try (the home demo caps its cost; past it, the deepest path found so far is returned).
export function plan(g, ticks = 40, budget = Infinity) {
  Q = PLAN.q
  const seen = new Set()
  const path = []
  let best = null
  let left = budget
  const dfs = (s, depth) => {
    if (depth === ticks) return true
    for (const m of MOVES) {
      if (left-- <= 0) return false
      const n = { ...s }
      for (let k = 0; k < TICK && !n.dead; k++) substep(n, m[0], m[1])
      if (n.dead) continue
      const key = `${depth},${Math.round(n.y * Q)},${Math.round(n.vy * Q / 10)},${n.ground ? 1 : 0},${n.dj ? 1 : 0},${n.prev ? 1 : 0},${n.slide > 0 ? 1 : 0},${Math.round(n.gy * 4)}`
      if (seen.has(key)) continue
      seen.add(key)
      path.push(m)
      if (!best || path.length > best.length) best = [...path]
      if (dfs(n, depth + 1)) return true
      path.pop()
    }
    return false
  }
  if (dfs({ ...g }, 0)) return path
  return left <= 0 && best ? best : null
}
