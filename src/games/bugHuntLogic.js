// Bug hunt rules: grid map, ray casting, bugs, waves. Pure (no React, no DOM), so it runs in the game,
// in the home demo and in plain Node.

export const FOV = 0.66 // camera plane length: a view about 67° wide
export const MAX_HP = 100
export const BORN = 0.35 // s a new bug takes to rise from the floor
export const DYING = 0.3 // s a zapped bug takes to fade
export const ZAP = 0.09 // s the bolt stays on screen
const PR = 0.22 // player radius (cells)
const SPEED = 3.1 // cells / s
const TURN = 2.6 // rad / s with the keys
const COOLDOWN = 0.26
const HEAL = 25
const PITCH = 0.7 // rad the view can tilt up or down
const VSLACK = 0.3 // the bolt bends this far up or down to a bug, so a level view still hits low crawlers
const BITE = 0.35 // a bug bites from this far past touching (closer and its sprite would fill the screen)
// Jump + bunny hop. A hop ≈ 0.29 cells high, ≈ 0.6 s in the air. Jumping again on the landing frame skips the
// ground friction, so speed carries; in the air, strafing while turning the same way adds speed (air strafe).
export const EYE = 0.5 // eye height on the ground (cells)
const GRAVITY = 6.2 // cells / s²
const JUMP_V = 1.9 // cells / s up at take-off
const JUMP_BUF = 0.1 // s a jump press waits for the ground (pressed just before landing still hops)
const AIR_WISH = 0.37 // air strafe: the most speed the keys add along their own direction (at 60 fps)
const AIR_ACCEL = 37 // cells / s² toward it
export const MAX_HOP = SPEED * 2 // bunny hop speed cap

// r = hit radius, w / h = sprite size, z = height above the floor (all in cells); rate = s between bites.
export const KINDS = {
  crawler: { hp: 2, speed: 1.25, dmg: 8, rate: 0.8, r: 0.3, w: 0.64, h: 0.43, z: 0 },
  flyer: { hp: 1, speed: 2.3, dmg: 5, rate: 0.6, r: 0.25, w: 0.52, h: 0.22, z: 0.4 },
  tank: { hp: 6, speed: 0.8, dmg: 18, rate: 1.1, r: 0.42, w: 0.9, h: 0.77, z: 0 },
}

// Survival arena: one room with pillars. The player starts in the middle.
const ARENA = [
  '###############',
  '#.............#',
  '#.##.......##.#',
  '#.#.........#.#',
  '#.....#.#.....#',
  '#.............#',
  '#...#.....#...#',
  '#.............#',
  '#...#.....#...#',
  '#.............#',
  '#.....#.#.....#',
  '#.#.........#.#',
  '#.##.......##.#',
  '#.............#',
  '###############',
]
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]

// Map = { w, h, m }: m[y * w + x] = 0 floor, 1 outer wall, 2 inner wall.
function parse(rows) {
  const h = rows.length
  const w = rows[0].length
  const m = new Uint8Array(w * h)
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) if (row[x] === '#') m[y * w + x] = x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 1 : 2
  })
  return { w, h, m }
}

// Maze level n (1, 2, …): a bigger maze with fewer shortcuts, more bugs, more tanks, faster and harder bites,
// a longer wake-up range and more bugs already hunting from the start. Level 1 = the old single maze.
// From level 2, a few halls (some with pillars) break up the corridors, so a big maze still has room and depth,
// and keys hide in dead ends: the gate stays locked until you have them all.
export function levelOf(n) {
  return {
    size: Math.min(22, 7 + n), // cells per side: 8, 9, … 22 (level 15)
    doors: Math.max(2, Math.round((7 + n) * (1 - (n - 1) * 0.2))), // extra doors (loops): 8, 7, 6, 4, then 2
    rooms: Math.min(6, n - 1), // halls: 0, 1, 2, … 6
    keys: n < 2 ? 0 : Math.min(3, 1 + Math.floor((n - 2) / 3)), // 0, then 1 (levels 2–4), 2 (5–7), 3
    bugs: Math.min(44, 7 + n * 3), // 10, 13, 16, … 44
    tank: Math.min(0.3, 0.06 + (n - 1) * 0.04),
    hunt: Math.min(0.5, (n - 1) * 0.1), // share of bugs awake from the start
    sight: Math.min(10, 5 + n), // a sleeping bug wakes when it sees you this close
    pace: Math.min(1.6, 1 + (n - 1) * 0.08), // speed ×
    harm: Math.min(2, 1 + (n - 1) * 0.12), // bite damage ×
    packs: Math.min(7, 3 + Math.floor((n - 1) / 2)),
  }
}

// How far the death fall has gone (0 → 1, eased; g.die = s since the last bite, set by the game). Drawing only.
export const fallOf = (g) => (g.die ? 1 - Math.pow(1 - Math.min(1, g.die / 0.8), 3) : 0)

// Depth-first maze on an n × n cell grid (cells sit on odd coordinates), plus extra doors so a wrong turn costs less,
// plus `rooms` halls of 2–3 × 2–3 cells: the walls inside are opened, half the halls keep their posts as pillars.
// Only walls are opened, so every cell stays reachable.
export function makeMaze(n = 8, rnd = Math.random, doors = n, rooms = 0) {
  const w = 2 * n + 1
  const m = new Uint8Array(w * w).fill(1)
  const seen = new Uint8Array(n * n)
  const stack = [[0, 0]]
  seen[0] = 1
  m[w + 1] = 0
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1]
    const open = DIRS.filter(([dx, dy]) => cx + dx >= 0 && cy + dy >= 0 && cx + dx < n && cy + dy < n && !seen[(cy + dy) * n + cx + dx])
    if (!open.length) {
      stack.pop()
      continue
    }
    const [dx, dy] = open[Math.floor(rnd() * open.length)]
    m[(2 * cy + 1 + dy) * w + 2 * cx + 1 + dx] = 0
    m[(2 * (cy + dy) + 1) * w + 2 * (cx + dx) + 1] = 0
    seen[(cy + dy) * n + cx + dx] = 1
    stack.push([cx + dx, cy + dy])
  }
  for (let i = 0, made = 0; i < 40 * n && made < doors; i++) {
    const x = 1 + Math.floor(rnd() * (w - 2))
    const y = 1 + Math.floor(rnd() * (w - 2))
    if ((x + y) % 2 === 0 || !m[y * w + x]) continue // only the wall between two cells
    m[y * w + x] = 0
    made++
  }
  for (let i = 0; i < rooms; i++) {
    const rw = 2 + Math.floor(rnd() * 2)
    const rh = 2 + Math.floor(rnd() * 2)
    const x0 = 2 * Math.floor(rnd() * (n - rw + 1)) + 1
    const y0 = 2 * Math.floor(rnd() * (n - rh + 1)) + 1
    const pillars = rnd() < 0.5
    for (let y = y0; y <= y0 + 2 * (rh - 1); y++)
      for (let x = x0; x <= x0 + 2 * (rw - 1); x++) if (!(pillars && x % 2 === 0 && y % 2 === 0)) m[y * w + x] = 0
  }
  for (let y = 1; y < w - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x]) m[y * w + x] = 2
  return { w, h: w, m }
}

export const wall = (map, x, y) => {
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  return cx < 0 || cy < 0 || cx >= map.w || cy >= map.h || map.m[cy * map.w + cx] !== 0
}

const blocked = (map, x, y, r) => wall(map, x - r, y - r) || wall(map, x + r, y - r) || wall(map, x - r, y + r) || wall(map, x + r, y + r)

// Moves per axis, so a body slides along a wall instead of sticking to it.
function slide(map, o, vx, vy, r) {
  if (!blocked(map, o.x + vx, o.y, r)) o.x += vx
  if (!blocked(map, o.x, o.y + vy, r)) o.y += vy
}

// Grid walk (DDA) from (px, py) along (rx, ry) to the first wall. `d` is in units of the ray's length, so a unit
// ray gives the real distance and a camera ray (dir + plane × k) gives the fisheye-free one. Returns one shared
// object: read it before the next call. `seen` (optional) collects every cell the ray crossed, for the minimap.
const hit = { d: 0, side: 0, kind: 0, u: 0 }
export function castRay(map, px, py, rx, ry, seen) {
  let mx = Math.floor(px)
  let my = Math.floor(py)
  const ddx = rx === 0 ? 1e30 : Math.abs(1 / rx)
  const ddy = ry === 0 ? 1e30 : Math.abs(1 / ry)
  const sx = rx < 0 ? -1 : 1
  const sy = ry < 0 ? -1 : 1
  let sdx = (rx < 0 ? px - mx : mx + 1 - px) * ddx
  let sdy = (ry < 0 ? py - my : my + 1 - py) * ddy
  let side = 0
  let kind = 1
  for (let i = 0; i < 96; i++) {
    if (sdx < sdy) {
      sdx += ddx
      mx += sx
      side = 0
    } else {
      sdy += ddy
      my += sy
      side = 1
    }
    if (mx < 0 || my < 0 || mx >= map.w || my >= map.h) {
      kind = 1
      break
    }
    kind = map.m[my * map.w + mx]
    if (seen) seen[my * map.w + mx] = 1
    if (kind) break
  }
  const d = side === 0 ? sdx - ddx : sdy - ddy
  const u = side === 0 ? py + d * ry : px + d * rx
  hit.d = d
  hit.side = side
  hit.kind = kind
  hit.u = u - Math.floor(u) // where along the wall tile the ray landed (0..1)
  return hit
}

// Clear line between two points?
export function see(map, x0, y0, x1, y1) {
  const dx = x1 - x0
  const dy = y1 - y0
  const d = Math.hypot(dx, dy)
  return d < 1e-6 || castRay(map, x0, y0, dx / d, dy / d).d >= d
}

// Room for a body of radius r to walk straight from one point to the other? Checks the centre line and both edges:
// a centre line that just grazes a corner would send a bug into that corner for good.
function clear(map, x0, y0, x1, y1, r) {
  const dx = x1 - x0
  const dy = y1 - y0
  const d = Math.hypot(dx, dy)
  if (d < 1e-6) return true
  const ox = (-dy / d) * r
  const oy = (dx / d) * r
  return see(map, x0, y0, x1, y1) && see(map, x0 + ox, y0 + oy, x1 + ox, y1 + oy) && see(map, x0 - ox, y0 - oy, x1 - ox, y1 - oy)
}

// Steps to (x, y) for every floor cell (-1 = walled off). Bugs walk it downhill around corners.
export function flow(map, x, y, out) {
  const d = out ?? new Int16Array(map.w * map.h)
  d.fill(-1)
  const q = [Math.floor(y) * map.w + Math.floor(x)]
  d[q[0]] = 0
  for (let i = 0; i < q.length; i++) {
    const c = q[i]
    const cx = c % map.w
    const cy = (c - cx) / map.w
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue
      const n = ny * map.w + nx
      if (map.m[n] || d[n] !== -1) continue
      d[n] = d[c] + 1
      q.push(n)
    }
  }
  return d
}

const bug = (g, kind, x, y, awake) => ({ id: g.nid++, kind, x, y, hp: KINDS[kind].hp, cd: 0.4, born: awake ? 0 : BORN, hit: 0, bite: 0, dead: 0, awake, ph: g.rnd() * 6 })

// level = the maze level to start on (Continue: the level reached last time).
export function newGame(mode = 'survival', rnd = Math.random, level = 1) {
  const map = parse(ARENA)
  const g = {
    mode,
    map,
    rnd,
    t: 0,
    p: { x: 7.5, y: 7.5, a: -Math.PI / 2, pitch: 0, vx: 0, vy: 0, z: 0, vz: 0, jb: 0 },
    hp: MAX_HP,
    kills: 0,
    shots: 0,
    hits: 0,
    wave: 0,
    pace: 1,
    bugs: [],
    items: [],
    exit: null,
    queue: [],
    spawnT: 0,
    gap: 1,
    busy: false,
    cool: 0,
    flash: 0, // 1 → 0 after a shot (muzzle glow)
    kick: 0, // 1 → 0 after a shot (recoil)
    hurt: 0, // 1 → 0 after a bite (red edge)
    heal: 0, // 1 → 0 after a pickup (green edge)
    walk: 0, // s spent moving (weapon bob)
    land: 0, // 1 → 0 after a landing (camera dip; 1 = a full hop's fall)
    zap: null,
    aim: null,
    aimD: 0,
    over: null, // 'dead' | 'quit' (End run)
    harm: 1, // bite damage ×
    sight: 6, // a sleeping bug wakes when it sees you this close
    nid: 1,
    seen: new Uint8Array(map.w * map.h),
    flow: new Int16Array(map.w * map.h),
    fcell: -1,
    keys: [], // maze: { x, y, ph } still to grab
    need: 0, // keys on this level
    got: 0,
    gateK: 1, // 0 locked → 1 open (eased once the last key is in)
    keyFx: 0, // 1 → 0 after grabbing a key (gold edge)
    locked: 0, // 1 → 0 after walking into the locked gate
  }
  if (mode === 'mazes') buildMaze(g, Math.max(1, level | 0))
  return g
}

// Puts the player at the start of maze level n (g.wave = the level). Score, kills and health carry over.
function buildMaze(g, n) {
  const L = levelOf(n)
  const rnd = g.rnd
  const map = makeMaze(L.size, rnd, L.doors, L.rooms)
  Object.assign(g, { map, wave: n, pace: L.pace, harm: L.harm, sight: L.sight, bugs: [], items: [], zap: null, aim: null })
  g.seen = new Uint8Array(map.w * map.h)
  g.flow = new Int16Array(map.w * map.h)
  g.fcell = -1
  g.p = { x: 1.5, y: 1.5, a: map.m[map.w + 2] ? Math.PI / 2 : 0, pitch: 0, vx: 0, vy: 0, z: 0, vz: 0, jb: 0 }
  const d = flow(map, 1.5, 1.5)
  const cells = []
  let far = map.w + 1
  for (let y = 1; y < map.h; y += 2)
    for (let x = 1; x < map.w; x += 2) {
      const c = y * map.w + x
      if (d[c] > d[far]) far = c
      if (d[c] >= 6) cells.push(c)
    }
  g.exit = { x: (far % map.w) + 0.5, y: Math.floor(far / map.w) + 0.5 }
  // Keys: dead ends (one way in) far from the start, spread apart and away from the gate. Few dead ends left →
  // the farthest cells instead.
  const at = (c) => [(c % map.w) + 0.5, Math.floor(c / map.w) + 0.5]
  const open = (c) => [1, -1, map.w, -map.w].filter((o) => !map.m[c + o]).length
  const pool = cells.filter((c) => c !== far && d[c] >= 8).sort((a, b) => (open(b) === 1) - (open(a) === 1) || d[b] - d[a])
  const keys = []
  for (const gap of [L.size * 0.7, L.size * 0.4, 0]) {
    for (const c of pool) {
      if (keys.length >= L.keys) break
      const [x, y] = at(c)
      const near = (q) => Math.hypot(q[0] - x, q[1] - y) < gap
      if (!keys.some((k) => k === c || near(at(k))) && !near([g.exit.x, g.exit.y])) keys.push(c)
    }
  }
  g.keys = keys.map((c) => ({ x: at(c)[0], y: at(c)[1], ph: rnd() * 6 }))
  g.need = keys.length
  g.got = 0
  g.gateK = g.need ? 0 : 1
  const spots = cells.filter((c) => c !== far && !keys.includes(c))
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[spots[i], spots[j]] = [spots[j], spots[i]]
  }
  const count = Math.min(L.bugs, spots.length - L.packs)
  // Hunters start awake, far from the player (they still need a while to arrive).
  let hunters = Math.round(count * L.hunt)
  for (let i = 0; i < count; i++) {
    const r = rnd()
    const b = bug(g, r < L.tank ? 'tank' : r < L.tank + 0.3 ? 'flyer' : 'crawler', ...at(spots[i]), false)
    if (hunters > 0 && d[spots[i]] >= 12) {
      b.awake = true
      hunters--
    }
    g.bugs.push(b)
  }
  spots.slice(count, count + L.packs).forEach((c) => g.items.push({ x: at(c)[0], y: at(c)[1], ph: rnd() * 6 }))
}

// A random floor cell whose distance to the player lies in [min, max].
function farCell(g, min, max = 99) {
  const { map, p } = g
  for (let i = 0; i < 80; i++) {
    const x = 1 + Math.floor(g.rnd() * (map.w - 2)) + 0.5
    const y = 1 + Math.floor(g.rnd() * (map.h - 2)) + 0.5
    const d = Math.hypot(x - p.x, y - p.y)
    if (!wall(map, x, y) && d >= min && d <= max) return [x, y]
  }
  return null
}

function nextWave(g) {
  g.wave++
  g.busy = true
  g.pace = Math.min(1.5, 1 + (g.wave - 1) * 0.05)
  const n = 3 + g.wave * 2
  for (let i = 0; i < n; i++) {
    const r = g.rnd()
    g.queue.push(g.wave >= 3 && r < 0.1 + g.wave * 0.01 ? 'tank' : g.wave >= 2 && r < 0.42 ? 'flyer' : 'crawler')
  }
}

// The bug under the crosshair: nearest one whose body crosses the aim line before a wall does.
function target(g, c, s, slack) {
  const { map, p } = g
  const tp = Math.tan(p.pitch || 0)
  const ez = EYE + (p.z || 0)
  let best = null
  let bd = castRay(map, p.x, p.y, c, s).d
  // Looking up or down, the bolt meets the ceiling or the floor before the wall.
  if (tp > 1e-3) bd = Math.min(bd, (1 - ez) / tp)
  else if (tp < -1e-3) bd = Math.min(bd, ez / -tp)
  for (const b of g.bugs) {
    if (b.dead) continue
    const dx = b.x - p.x
    const dy = b.y - p.y
    const depth = dx * c + dy * s
    if (depth < 0.05 || depth >= bd) continue
    const k = KINDS[b.kind]
    if (Math.abs(dy * c - dx * s) > k.r + slack) continue
    const y = ez + tp * depth // height of the aim line where it passes the bug
    if (y < k.z - VSLACK || y > k.z + k.h + VSLACK) continue
    best = b
    bd = depth
  }
  g.aimD = bd
  return best
}

// One frame. inp = { fwd, strafe, turn (each −1..1), look / lookY (rad, mouse / touch), fire, assist (wider aim on touch),
// jump (a fresh press this frame), hop (held: jump on every landing; touch button) }.
export function step(g, inp, dt) {
  if (g.over) return
  const { map, p } = g
  g.t += dt
  p.a += (inp.turn || 0) * TURN * dt + (inp.look || 0)
  p.pitch = Math.max(-PITCH, Math.min(PITCH, (p.pitch || 0) + (inp.lookY || 0)))
  const c = Math.cos(p.a)
  const s = Math.sin(p.a)
  let f = inp.fwd || 0
  let r = inp.strafe || 0
  const len = Math.hypot(f, r)
  if (len > 1) {
    f /= len
    r /= len
  }
  // Up and down: fall, land, then take off again if a jump is waiting (same frame: no ground friction).
  p.jb = inp.jump ? JUMP_BUF : Math.max(0, (p.jb || 0) - dt)
  if (p.z > 0 || p.vz > 0) {
    p.vz -= GRAVITY * dt
    p.z += p.vz * dt
    if (p.z <= 0) {
      g.land = Math.min(1, -p.vz / JUMP_V)
      p.z = 0
      p.vz = 0
    }
  }
  let air = p.z > 0 || p.vz > 0
  if (!air && (p.jb > 0 || inp.hop)) {
    p.vz = JUMP_V
    p.jb = 0
    air = true
  }
  g.land = Math.max(0, (g.land || 0) - dt * 5)

  p.vx = p.vx || 0
  p.vy = p.vy || 0
  if (air) {
    // Air strafe: the keys only add speed along their own direction up to a small wish, so strafing while
    // turning keeps finding new room and builds speed (a wish that grows with dt keeps the gain fps-fair).
    if (f || r) {
      const wl = Math.hypot(f, r)
      const wx = (c * f - s * r) / wl
      const wy = (s * f + c * r) / wl
      const add = AIR_WISH * wl * Math.sqrt(dt * 60) - (p.vx * wx + p.vy * wy)
      if (add > 0) {
        const a = Math.min(add, AIR_ACCEL * wl * dt)
        p.vx += a * wx
        p.vy += a * wy
      }
    }
    const sp = Math.hypot(p.vx, p.vy)
    if (sp > MAX_HOP) {
      p.vx *= MAX_HOP / sp
      p.vy *= MAX_HOP / sp
    }
  } else {
    // Speed eases to the wanted one: starting and stopping take a moment, like a body with weight.
    const ease = Math.min(1, dt * 12)
    p.vx += ((c * f - s * r) * SPEED - p.vx) * ease
    p.vy += ((s * f + c * r) * SPEED - p.vy) * ease
  }
  const ox = p.x
  const oy = p.y
  slide(map, p, p.vx * dt, p.vy * dt, PR)
  // A wall stops the speed going into it (in the air nothing else would).
  if (air) {
    if (p.x === ox) p.vx = 0
    if (p.y === oy) p.vy = 0
  }
  if (!air) g.walk += Math.min(1, Math.hypot(p.vx, p.vy) / SPEED) * dt
  g.cool -= dt
  g.flash = Math.max(0, g.flash - dt * 9)
  g.kick = Math.max(0, g.kick - dt * 6)
  g.hurt = Math.max(0, g.hurt - dt * 1.8)
  g.heal = Math.max(0, g.heal - dt * 2.2)
  if (g.zap && (g.zap.t -= dt) <= 0) g.zap = null

  const cell = Math.floor(p.y) * map.w + Math.floor(p.x)
  if (cell !== g.fcell) {
    flow(map, p.x, p.y, g.flow)
    g.fcell = cell
  }

  for (const b of g.bugs) {
    const k = KINDS[b.kind]
    if (b.dead) {
      b.dead += dt
      continue
    }
    b.ph += dt
    b.hit = Math.max(0, b.hit - dt * 10)
    b.bite = Math.max(0, b.bite - dt * 5)
    const dx = p.x - b.x
    const dy = p.y - b.y
    const d = Math.hypot(dx, dy)
    if (!b.awake) {
      if (d < g.sight && see(map, b.x, b.y, p.x, p.y)) b.awake = true
      else continue
    }
    if (b.born < BORN) {
      b.born += dt
      continue
    }
    b.cd -= dt
    if (d > k.r + PR + BITE) {
      let tx = p.x
      let ty = p.y
      if (!clear(map, b.x, b.y, p.x, p.y, k.r * 0.7)) {
        // No room to go straight: head for the next cell on the shortest way round.
        const cx = Math.floor(b.x)
        const cy = Math.floor(b.y)
        let low = g.flow[cy * map.w + cx]
        for (const [ox, oy] of DIRS) {
          const v = g.flow[(cy + oy) * map.w + cx + ox]
          if (v >= 0 && v < low) {
            low = v
            tx = cx + ox + 0.5
            ty = cy + oy + 0.5
          }
        }
      }
      const ux = tx - b.x
      const uy = ty - b.y
      const ul = Math.hypot(ux, uy) || 1
      const sp = k.speed * g.pace * dt
      slide(map, b, (ux / ul) * sp, (uy / ul) * sp, k.r * 0.7)
    } else if (b.cd <= 0) {
      b.cd = k.rate
      b.bite = 1
      g.hurt = 1
      g.hp -= k.dmg * g.harm
      if (g.hp <= 0) {
        g.hp = 0
        g.over = 'dead'
      }
    }
  }

  // Bugs push each other apart, so a swarm spreads instead of stacking into one sprite.
  for (let i = 0; i < g.bugs.length; i++) {
    const a = g.bugs[i]
    if (a.dead) continue
    for (let j = i + 1; j < g.bugs.length; j++) {
      const b = g.bugs[j]
      if (b.dead) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy)
      const over = (KINDS[a.kind].r + KINDS[b.kind].r) * 0.8 - d
      if (over <= 0 || d < 1e-6) continue
      const px = (dx / d) * over * 0.5
      const py = (dy / d) * over * 0.5
      slide(map, a, -px, -py, KINDS[a.kind].r * 0.7)
      slide(map, b, px, py, KINDS[b.kind].r * 0.7)
    }
  }
  g.bugs = g.bugs.filter((b) => b.dead < DYING)

  g.aim = target(g, c, s, inp.assist ? 0.22 : 0.05)
  if (inp.fire && g.cool <= 0) {
    const b = g.aim
    g.cool = COOLDOWN
    g.shots++
    g.flash = 1
    g.kick = 1
    g.zap = { t: ZAP, d: g.aimD, z: b ? KINDS[b.kind].z + KINDS[b.kind].h / 2 : EYE + (p.z || 0) + Math.tan(p.pitch) * g.aimD }
    if (b) {
      g.hits++
      b.hp--
      b.hit = 1
      b.awake = true
      if (b.hp <= 0) {
        b.dead = 1e-6
        g.kills++
        g.aim = null
      }
    }
  }

  g.items = g.items.filter((it) => {
    it.ph += dt
    if (g.hp >= MAX_HP || Math.hypot(it.x - p.x, it.y - p.y) > 0.5) return true
    g.hp = Math.min(MAX_HP, g.hp + HEAL)
    g.heal = 1
    return false
  })

  // Keys: walk over one to grab it. The last one unlocks the gate (it lights up over ≈ 0.4 s).
  g.keys = g.keys.filter((k) => {
    k.ph += dt
    if (Math.hypot(k.x - p.x, k.y - p.y) > 0.55) return true
    g.got++
    g.keyFx = 1
    return false
  })
  g.keyFx = Math.max(0, g.keyFx - dt * 2)
  g.locked = Math.max(0, g.locked - dt)
  if (g.got >= g.need) g.gateK = Math.min(1, g.gateK + dt * 2.5)

  if (g.over) return
  // The gate: next (harder) level, a small heal on the way. Locked until every key is in.
  if (g.exit && Math.hypot(g.exit.x - p.x, g.exit.y - p.y) < 0.6) {
    if (g.got < g.need) {
      g.locked = 1
      return
    }
    g.hp = Math.min(MAX_HP, g.hp + HEAL)
    g.heal = 1
    buildMaze(g, g.wave + 1)
    return
  }
  if (g.mode !== 'survival') return

  // Waves: bugs rise one by one far from the player; a cleared wave leaves a health pack, then a short break.
  const alive = g.bugs.reduce((n, b) => n + (b.dead ? 0 : 1), 0)
  if (!g.queue.length && !alive) {
    if (g.busy) {
      g.busy = false
      g.gap = 2.2
      const spot = g.items.length < 2 && farCell(g, 2, 6)
      if (spot) g.items.push({ x: spot[0], y: spot[1], ph: 0 })
    }
    g.gap -= dt
    if (g.gap <= 0) nextWave(g)
  } else if (g.queue.length && alive < 10 && (g.spawnT -= dt) <= 0) {
    const spot = farCell(g, 4.5) ?? farCell(g, 2.5)
    if (spot) g.bugs.push(bug(g, g.queue.pop(), spot[0], spot[1], true))
    g.spawnT = 0.5
  }
}

// Autopilot for the home demo (and for checks in Node): turn to the nearest bug in sight, zap, back off when close.
export function bot(g) {
  const p = g.p
  let best = null
  let bd = 1e9
  for (const b of g.bugs) {
    if (b.dead) continue
    const d = Math.hypot(b.x - p.x, b.y - p.y)
    if (d < bd && see(g.map, p.x, p.y, b.x, b.y)) {
      best = b
      bd = d
    }
  }
  if (!best) return { turn: 0.4 }
  let da = Math.atan2(best.y - p.y, best.x - p.x) - p.a
  da = Math.atan2(Math.sin(da), Math.cos(da))
  return { turn: Math.max(-1, Math.min(1, da * 5)), fire: Math.abs(da) < 0.07, fwd: bd < 2 ? -0.6 : 0 }
}
