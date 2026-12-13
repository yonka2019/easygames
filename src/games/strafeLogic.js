// Surfer + Parkour: first-person movement in the style of the classic Source mods (surf ramps, KZ jumps).
// Ground friction; air strafing (speed only grows sideways to your motion: at most AIR_CAP along the wish);
// bunny hops (a jump on the landing tick skips the friction and the walk speed cap); ramps too steep to stand
// on (normal z < MIN_NZ) that you surf: gravity pulls you down, the ramp turns it into speed.
// Endless worlds of convex brushes (blocks, ramps). Pure rules (no DOM): the game, the home demos, Node checks.
// Units ≈ an inch. Z is up, X = the way forward, Y = to the left. Original maps: generated, nothing copied.

export const TICK = 1 / 128 // fixed step: the same moves on every frame rate
export const HULL = [16, 16, 36] // half size of the player's box; the position is its centre
export const EYE = 28 // eye above the centre (64 above the feet)
export const GRAVITY = 800
export const JUMP_V = Math.sqrt(2 * GRAVITY * 57) // ≈ 302: 57 high
export const MAX_SPEED = 250 // walk speed (and the wish speed)
export const AIR_CAP = 30 // air strafe: the wish only counts up to this along its own direction
const STOP_SPEED = 80
const STEP_H = 18 // walks up steps this high
const MAX_VEL = 3500
const NON_JUMP_VZ = 140 // rising faster than this = not on the ground
export const MIN_NZ = 0.7 // steeper than this = no footing (surf)
export const JUMP_BUF = 0.1 // s a jump press waits for the ground (fresh presses only: holding never hops)
const EPS = 0.03125
const TURN = 2.6 // rad / s, ← → keys
// Per mode: ground accel, air accel, friction (surf = an easy air feel, KZ = tighter ground control).
export const RULES = {
  surf: { accel: 10, air: 150, friction: 4 },
  kz: { accel: 6.5, air: 100, friction: 5.2 },
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const norm = (a) => {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const neg = (a) => [-a[0], -a[1], -a[2]]
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// ---- Brushes: convex solids given by planes (n · p ≤ d inside) ----

// Corners = where three planes meet inside all others; faces = the corners on each plane, in turn order (counter-
// clockwise seen from outside). Collision uses the faces plus bevels (the bounds' axis planes and edge × axis planes),
// so the player's box slides cleanly over edges and ridges instead of catching on them.
export function brush(planes, kind, extra = {}) {
  const pl = planes.map(({ n, d }) => {
    const l = len(n)
    return { n: [n[0] / l, n[1] / l, n[2] / l], d: d / l }
  })
  const verts = []
  for (let i = 0; i < pl.length; i++)
    for (let j = i + 1; j < pl.length; j++)
      for (let k = j + 1; k < pl.length; k++) {
        const bc = cross(pl[j].n, pl[k].n)
        const det = dot(pl[i].n, bc)
        if (Math.abs(det) < 1e-9) continue
        const ca = cross(pl[k].n, pl[i].n)
        const ab = cross(pl[i].n, pl[j].n)
        const p = [0, 1, 2].map((m) => (pl[i].d * bc[m] + pl[j].d * ca[m] + pl[k].d * ab[m]) / det)
        if (pl.every((q) => dot(q.n, p) <= q.d + 0.01) && !verts.some((v) => len(add(v, p, -1)) < 0.01)) verts.push(p)
      }
  const faces = []
  for (const q of pl) {
    const on = verts.filter((v) => Math.abs(dot(q.n, v) - q.d) < 0.02)
    if (on.length < 3) continue
    const c = on.reduce((s, v) => add(s, v, 1 / on.length), [0, 0, 0])
    const u = norm(Math.abs(q.n[2]) < 0.9 ? cross([0, 0, 1], q.n) : cross([1, 0, 0], q.n))
    const w = cross(q.n, u)
    const ang = (v) => {
      const r = add(v, c, -1)
      return Math.atan2(dot(r, w), dot(r, u))
    }
    on.sort((a, b) => ang(a) - ang(b))
    faces.push({ n: q.n, verts: on })
  }
  const min = [0, 1, 2].map((m) => Math.min(...verts.map((v) => v[m])))
  const max = [0, 1, 2].map((m) => Math.max(...verts.map((v) => v[m])))
  const clip = [...pl]
  // A ramp's bevels never make a flat top: its ridge stays sharp (you slide off a side instead of standing on it).
  const addPlane = (n, d) => {
    if (extra.sharp && n[2] >= MIN_NZ) return
    if (!clip.some((q) => dot(q.n, n) > 0.9999 && Math.abs(q.d - d) < 0.01)) clip.push({ n, d })
  }
  for (let m = 0; m < 3; m++) {
    const e = [0, 0, 0]
    e[m] = 1
    addPlane(e, max[m])
    addPlane(neg(e), -min[m])
  }
  for (const f of faces)
    for (let i = 0; i < f.verts.length; i++) {
      const a = f.verts[i]
      const e = add(f.verts[(i + 1) % f.verts.length], a, -1)
      for (let m = 0; m < 3; m++) {
        const ax = [0, 0, 0]
        ax[m] = 1
        const c = cross(e, ax)
        if (len(c) < 1e-3 * len(e)) continue
        for (const n of [norm(c), neg(norm(c))]) {
          const d = dot(n, a)
          if (verts.every((v) => dot(n, v) <= d + 0.01)) addPlane(n, d)
        }
      }
    }
  // The box's reach past each plane (Minkowski sum: an expanded plane stops the box's centre), 0.1 short: a box placed
  // exactly on a surface (a spawn, a checkpoint) counts as outside it, never stuck inside and falling through.
  for (const q of clip) q.off = Math.abs(q.n[0]) * HULL[0] + Math.abs(q.n[1]) * HULL[1] + Math.abs(q.n[2]) * HULL[2] - 0.1
  return { planes: pl, clip, faces, min, max, kind, ...extra }
}

export const box = (x0, y0, z0, x1, y1, z1, kind, extra) =>
  brush(
    [
      { n: [1, 0, 0], d: x1 },
      { n: [-1, 0, 0], d: -x0 },
      { n: [0, 1, 0], d: y1 },
      { n: [0, -1, 0], d: -y0 },
      { n: [0, 0, 1], d: z1 },
      { n: [0, 0, -1], d: -z0 },
    ],
    kind,
    extra,
  )

// Surf ramp: a ridge from (x, y, z) running `len` along the heading `head` (radians from +X) and down (`drop` per
// unit), two slopes at angle `a` (too steep to stand on), H deep. Its nose leans back like a ship's bow, so flying into
// it lifts you onto the ramp, never a wall. Built along +X from the origin, then turned and moved into place.
const NOSE = 0.6
export function ramp({ x, y, z, len, head = 0, drop, a, H }, extra = {}) {
  const r = norm([1, 0, -drop])
  const slope = (s) => {
    let n = norm(cross(r, [0, s * Math.cos(a), -Math.sin(a)]))
    if (n[2] < 0) n = neg(n)
    return { n, d: 0 }
  }
  let nb = norm(cross(r, [0, 1, 0]))
  if (nb[2] > 0) nb = neg(nb)
  const nf = norm([-1, 0, NOSE])
  const local = [slope(1), slope(-1), { n: nb, d: dot(nb, [0, 0, -H]) }, { n: nf, d: 0 }, { n: [1, 0, 0], d: len }]
  // Plane n·p = d in the ramp's frame → (R n)·p = d + (R n)·start in the world.
  const c = Math.cos(head)
  const sn = Math.sin(head)
  const at = [x, y, z]
  const planes = local.map(({ n, d }) => {
    const w = [n[0] * c - n[1] * sn, n[0] * sn + n[1] * c, n[2]]
    return { n: w, d: d + dot(w, at) }
  })
  return brush(planes, 'ramp', { x, y, z, len, head, drop, a, H, sharp: true, ...extra })
}

// ---- Collision: sweep the player's box through the brushes (the classic clip-box-to-brush test) ----
// Returns { f (share of the way done), n (hit plane), brush, end }.
export function trace(g, a, b) {
  let f = 1
  let n = null
  let hit = null
  const lo0 = Math.min(a[0], b[0]) - HULL[0] - 1
  const hi0 = Math.max(a[0], b[0]) + HULL[0] + 1
  const lo1 = Math.min(a[1], b[1]) - HULL[1] - 1
  const hi1 = Math.max(a[1], b[1]) + HULL[1] + 1
  const lo2 = Math.min(a[2], b[2]) - HULL[2] - 1
  const hi2 = Math.max(a[2], b[2]) + HULL[2] + 1
  for (const br of g.brushes) {
    if (br.max[0] < lo0 || br.min[0] > hi0 || br.max[1] < lo1 || br.min[1] > hi1 || br.max[2] < lo2 || br.min[2] > hi2) continue
    let enter = -1
    let exit = 1
    let en = null
    let out = false
    let miss = false
    for (const q of br.clip) {
      const d = q.d + q.off
      const da = dot(q.n, a) - d
      const db = dot(q.n, b) - d
      if (da > 0) out = true
      if (da > 0 && (db >= EPS || db >= da)) {
        miss = true
        break
      }
      if (da <= 0 && db <= 0) continue
      if (da > db) {
        const t = (da - EPS) / (da - db)
        if (t > enter) {
          enter = t
          en = q.n
        }
      } else {
        const t = (da + EPS) / (da - db)
        if (t < exit) exit = t
      }
    }
    // Started inside (a rounding slip): let the box move out instead of sticking.
    if (miss || !out) continue
    if (enter < exit && enter > -1 && enter < f) {
      f = Math.max(0, enter)
      n = en
      hit = br
    }
  }
  return { f, n, brush: hit, end: f === 1 ? b : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f] }
}

// ---- Movement ----

function clipVel(v, n) {
  const back = dot(v, n)
  const o = [v[0] - n[0] * back, v[1] - n[1] * back, v[2] - n[2] * back]
  for (let m = 0; m < 3; m++) if (o[m] > -0.1 && o[m] < 0.1) o[m] = 0
  const adj = dot(o, n)
  return adj < 0 ? add(o, n, -adj) : o
}

// Move along the velocity, sliding along whatever is hit (up to 4 hits a tick).
function slide(g, p, dt) {
  let v = p.vel
  let time = dt
  const primal = v
  let orig = v
  const planes = []
  for (let bump = 0; bump < 4; bump++) {
    if (!v[0] && !v[1] && !v[2]) break
    const tr = trace(g, p.pos, add(p.pos, v, time))
    if (tr.f > 0) {
      p.pos = tr.end
      orig = v
      planes.length = 0
    }
    if (tr.f === 1) break
    time -= time * tr.f
    if (planes.length >= 5) {
      v = [0, 0, 0]
      break
    }
    // The same plane again (rounding): nudge off it instead of creasing it with itself (that would stop you dead).
    if (planes.some((n) => dot(n, tr.n) > 0.99)) {
      v = add(v, tr.n)
      continue
    }
    planes.push(tr.n)
    if (planes.length === 1 && !p.ground) {
      v = clipVel(orig, tr.n)
      orig = v
      continue
    }
    let i = 0
    for (; i < planes.length; i++) {
      v = clipVel(orig, planes[i])
      let j = 0
      for (; j < planes.length; j++) if (j !== i && dot(v, planes[j]) < 0) break
      if (j === planes.length) break
    }
    if (i === planes.length) {
      if (planes.length !== 2) {
        v = [0, 0, 0]
        break
      }
      const dir = norm(cross(planes[0], planes[1]))
      v = add([0, 0, 0], dir, dot(dir, v))
    }
    if (dot(v, primal) <= 0) {
      v = [0, 0, 0]
      break
    }
  }
  p.vel = v
}

function accelerate(v, dir, speed, a, dt) {
  const add_ = speed - dot(v, dir)
  if (add_ <= 0) return
  const k = Math.min(a * dt * speed, add_)
  v[0] += k * dir[0]
  v[1] += k * dir[1]
  v[2] += k * dir[2]
}

// The air strafe: only the part of the velocity along the wish counts, against AIR_CAP, so a wish across your motion
// (strafe key + turning the same way) keeps adding speed.
function airAccelerate(v, dir, speed, a, dt) {
  const add_ = Math.min(speed, AIR_CAP) - dot(v, dir)
  if (add_ <= 0) return
  const k = Math.min(a * speed * dt, add_)
  v[0] += k * dir[0]
  v[1] += k * dir[1]
  v[2] += k * dir[2]
}

function friction(p, f, dt) {
  const v = p.vel
  const sp = len(v)
  if (sp < 0.1) return
  const k = Math.max(0, sp - Math.max(sp, STOP_SPEED) * f * dt) / sp
  v[0] *= k
  v[1] *= k
  v[2] *= k
}

// On the ground = standing on something flat enough, not rising fast.
function categorize(g, p) {
  if (p.vel[2] > NON_JUMP_VZ) {
    p.ground = null
    return
  }
  const tr = trace(g, p.pos, [p.pos[0], p.pos[1], p.pos[2] - 2])
  if (tr.n && tr.n[2] >= MIN_NZ) {
    p.ground = tr.brush
    p.pos = tr.end
  } else p.ground = null
}

// Down a slope or off a step's edge: keep the feet on the ground.
function stayDown(g, p) {
  const up = trace(g, p.pos, [p.pos[0], p.pos[1], p.pos[2] + 2])
  const tr = trace(g, up.end, [p.pos[0], p.pos[1], p.pos[2] - STEP_H])
  if (tr.f > 0 && tr.f < 1 && tr.n[2] >= MIN_NZ && Math.abs(p.pos[2] - tr.end[2]) > 0.25) p.pos = tr.end
}

// Ground move: the plain slide, or the same lifted a step (up, along, down), whichever gets farther.
function stepMove(g, p, dt) {
  const start = p.pos
  const startVel = p.vel
  slide(g, p, dt)
  const downPos = p.pos
  const downVel = p.vel
  p.pos = trace(g, start, [start[0], start[1], start[2] + STEP_H]).end
  p.vel = startVel
  slide(g, p, dt)
  const dn = trace(g, p.pos, [p.pos[0], p.pos[1], p.pos[2] - STEP_H])
  const far = (q) => (q[0] - start[0]) ** 2 + (q[1] - start[1]) ** 2
  if (!dn.n || dn.n[2] < MIN_NZ || far(downPos) > far(dn.end)) {
    p.pos = downPos
    p.vel = downVel
    return
  }
  p.pos = dn.end
  p.vel = [p.vel[0], p.vel[1], downVel[2]]
}

function walk(g, p, dir, speed, dt) {
  p.vel[2] = 0
  accelerate(p.vel, dir, speed, g.rules.accel, dt)
  p.vel[2] = 0
  const sp = len(p.vel)
  if (sp > MAX_SPEED) p.vel = p.vel.map((v) => (v * MAX_SPEED) / sp) // the ground caps you at walk speed
  if (sp < 1) {
    p.vel = [0, 0, 0]
    return
  }
  const dest = [p.pos[0] + p.vel[0] * dt, p.pos[1] + p.vel[1] * dt, p.pos[2]]
  const tr = trace(g, p.pos, dest)
  if (tr.f === 1) p.pos = dest
  else stepMove(g, p, dt)
  stayDown(g, p)
}

// One fixed tick. input: { fwd, side (−1..1; side + = right) }; yaw is the player's own.
export function tick(g, input) {
  const p = g.p
  const dt = TICK
  p.prev = p.pos
  const cy = Math.cos(p.yaw)
  const sy = Math.sin(p.yaw)
  const fm = (input.fwd || 0) * 450
  const sm = (input.side || 0) * 450
  let dir = [cy * fm + sy * sm, sy * fm - cy * sm, 0]
  let speed = len(dir)
  dir = speed ? [dir[0] / speed, dir[1] / speed, 0] : [0, 0, 0]
  speed = Math.min(speed, MAX_SPEED)

  if (!p.ground) p.vel[2] -= (GRAVITY * dt) / 2
  if (p.buf > 0 && p.ground) {
    p.vel = [p.vel[0], p.vel[1], JUMP_V]
    p.ground = null
    p.buf = 0
    g.jumps++
  }
  p.buf = Math.max(0, p.buf - dt)
  if (p.ground) {
    p.vel[2] = 0
    friction(p, g.rules.friction, dt)
  }
  p.vel = p.vel.map((v) => clamp(v, -MAX_VEL, MAX_VEL))
  if (p.ground) walk(g, p, dir, speed, dt)
  else {
    airAccelerate(p.vel, dir, speed, g.rules.air, dt)
    slide(g, p, dt)
  }
  const wasAir = !p.ground
  categorize(g, p)
  if (!p.ground) p.vel[2] -= (GRAVITY * dt) / 2
  else {
    if (wasAir) g.land = 1
    g.on = p.ground // the last thing stood on (a hop off it in the same frame still counts)
    p.vel[2] = 0
  }
  p.vel = p.vel.map((v) => clamp(v, -MAX_VEL, MAX_VEL))
  g.t += dt
}

// ---- Worlds ----

const AHEAD = { surf: 16000, kz: 3400 } // built this far ahead
const BACK = { surf: 4000, kz: 1800 } // kept this far behind (KZ: behind the checkpoint too)

// Surf: ramp after ramp, each lower, a gap to fly and a side step between them; the course bends: each ramp turns a
// little from the last (5–15° early, up to 25° far out, never past ±40° from forward, so it never loops back). Longer
// gaps, shorter ramps, bigger side steps and turns the farther you get.
const SURF_H = 420
const MAX_HEAD = 0.7 // the course's heading stays within ±40° of forward
// The first ramp starts under the start box, ridge off to the left: walk off the box onto its right side.
function surfStart(g) {
  g.brushes.push(box(-420, -170, -96, 240, 170, 0, 'start', { id: g.ids++ }))
  g.p.pos = [-280, 0, HULL[2]]
  g.p.pitch = -0.3
  g.gen = { x: -380, y: 230, z: -170, n: 0, side: -1, head: 0 }
}
function surfNext(g) {
  const s = g.gen
  const r = g.rnd
  const diff = clamp(s.x / 90000, 0, 1)
  const L = (3400 - 1500 * diff) * (0.8 + 0.4 * r())
  const drop = 0.07 + 0.09 * r()
  const a = ((52 + 10 * r()) * Math.PI) / 180
  g.brushes.push(ramp({ x: s.x, y: s.y, z: s.z, len: L, head: s.head, drop, a, H: SURF_H }, { id: g.ids++, hue: s.n % 4 }))
  s.n++
  // The next one's turn (the first two ramps run straight): back toward forward when far off it.
  let head = s.head
  if (s.n >= 2 && r() < 0.85) {
    const mag = ((5 + (10 + 10 * diff) * r()) * Math.PI) / 180
    const back = Math.abs(s.head) > 0.3 && r() < 0.8
    head = clamp(s.head + (back ? -Math.sign(s.head) : r() < 0.5 ? -1 : 1) * mag, -MAX_HEAD, MAX_HEAD)
  }
  // Past the next nose's foot (it leans back NOSE × H) and its turned back corner: no V-shaped crevice between two
  // ramps to get stuck in.
  const gap = Math.max(NOSE * SURF_H + 80 + 340 * Math.abs(Math.sin(head - s.head)), (260 + 560 * diff) * (0.7 + 0.6 * r()))
  if (r() < 0.75) s.side = -s.side
  const endZ = s.z - drop * L
  const f = [Math.cos(s.head), Math.sin(s.head)]
  const side = s.side * (90 + (110 + 330 * diff) * r())
  s.x += f[0] * (L + gap) - f[1] * side
  s.y += f[1] * (L + gap) + f[0] * side
  s.z = endZ - 230 - 0.3 * gap
  s.head = head
}

// KZ: blocks to jump between along a wandering line, each gap sized from the jump's reach at walk speed (no strafe or
// bhop needed; they make it easier). Some rows of small bhop blocks; a stage pad (auto checkpoint) every 10 blocks.
// Reach = how far the feet can travel and come down `dh` higher, at walk speed, with the box hanging over both edges.
export const reach = (dh) => {
  const t = (JUMP_V + Math.sqrt(Math.max(0, JUMP_V * JUMP_V - 2 * GRAVITY * dh))) / GRAVITY
  return MAX_SPEED * t + 2 * HULL[0] - 24
}
const BHOP_W = 80
const BHOP_STEP = MAX_SPEED * ((2 * JUMP_V) / GRAVITY) // centre to centre = one flat hop at walk speed (≈ 189)
function kzStart(g) {
  const pad = box(-170, -170, -700, 170, 170, 0, 'pad', { id: g.ids++, stage: 0 })
  g.brushes.push(pad)
  g.p.pos = [-90, 0, HULL[2]]
  g.cp = { pos: g.p.pos, yaw: 0, pitch: 0, pad: pad.id, stage: 0 }
  g.gen = { last: pad, top: 0, head: 0, n: 0, bhop: 0 }
}
function kzNext(g) {
  const s = g.gen
  const r = g.rnd
  const prev = s.last
  const diff = clamp(prev.max[0] / 30000, 0, 1)
  s.n++
  let kind = 'block'
  let w
  let l
  let dh
  let k
  let deep = 700
  if (s.n % 10 === 0) {
    kind = 'pad'
    w = l = 240
    dh = -(16 + 32 * r())
    k = 0.55
  } else if (s.bhop > 0) {
    kind = 'bhop'
    w = l = BHOP_W
    dh = 0
    k = 0.5
    s.bhop--
  } else {
    if (prev.max[0] > 1200 && r() < 0.14) s.bhop = 3 + Math.floor(r() * 4)
    w = 80 + 150 * r() * (1 - 0.4 * diff)
    l = 80 + 150 * r() * (1 - 0.4 * diff)
    dh = r() < 0.4 ? 8 + 26 * r() : -(8 + 80 * r())
    if (s.top > 240) dh = -Math.abs(dh)
    if (s.top < -240) dh = Math.min(34, Math.abs(dh))
    k = 0.45 + 0.4 * diff + 0.1 * r()
    if (dh > 0) k *= 0.75 // up jumps: little run-up on a small block, so less of the reach
    if (prev.kind === 'bhop') {
      dh = -(8 + 40 * r()) // out of a bhop row: level or down, never up (no run-up there)
      k = 0.5
    }
    if (r() < 0.3) deep = 28 // a thin slab now and then
  }
  // Up a lot: wide enough that a jump from the very edge is above the top before reaching the face.
  let gap = Math.max(48, reach(dh) * k)
  if (dh > 24) gap = Math.max(gap, 100)
  // A bhop row runs straight and flat, one hop at walk speed from centre to centre: hop through it, or land and
  // jump each block.
  const row = kind === 'bhop' && prev.kind === 'bhop'
  if (!row) s.head = clamp(s.head + (r() - 0.5) * 0.9, -0.75, 0.75)
  const d = [Math.cos(s.head), Math.sin(s.head)]
  const sup = (hx, hy) => Math.abs(d[0]) * hx + Math.abs(d[1]) * hy
  const pc = [(prev.min[0] + prev.max[0]) / 2, (prev.min[1] + prev.max[1]) / 2]
  if (prev.kind === 'pad') prev.arrow = d // arrows on the pad point this way (drawn by the view)
  let dist = row ? BHOP_STEP : sup((prev.max[0] - prev.min[0]) / 2, (prev.max[1] - prev.min[1]) / 2) + gap + sup(w / 2, l / 2)
  const top = s.top + dh
  // Never inside or touching a recent block: push it along until it is clear.
  const near = g.brushes.slice(-8)
  let b
  for (let tries = 0; tries < 12; tries++) {
    const cx = pc[0] + d[0] * dist
    const cy = pc[1] + d[1] * dist
    b = box(cx - w / 2, cy - l / 2, top - deep, cx + w / 2, cy + l / 2, top, kind, { id: g.ids++, ...(kind === 'pad' ? { stage: s.n / 10 } : {}) })
    if (!near.some((o) => o.min[0] < b.max[0] + 40 && o.max[0] > b.min[0] - 40 && o.min[1] < b.max[1] + 40 && o.max[1] > b.min[1] - 40)) break
    dist += 40
  }
  g.brushes.push(b)
  s.last = b
  s.top = top
}

const front = (g) => (g.mode === 'surf' ? g.gen.x : g.gen.last.max[0])

// Builds ahead, drops what is far behind (KZ keeps everything from the checkpoint on, so a teleport lands on it).
export function extend(g) {
  let changed = false
  while (front(g) < g.p.pos[0] + AHEAD[g.mode]) {
    if (g.mode === 'surf') surfNext(g)
    else kzNext(g)
    changed = true
  }
  const back = Math.min(g.p.pos[0], g.cp ? g.cp.pos[0] : Infinity) - BACK[g.mode]
  if (g.brushes.some((b) => b.max[0] < back)) {
    g.brushes = g.brushes.filter((b) => b.max[0] >= back || b === g.gen.last)
    changed = true
  }
  if (changed) g.ver++
}

export function newRun(mode, rnd = Math.random) {
  const g = {
    mode,
    rules: RULES[mode],
    rnd,
    t: 0,
    acc: 0,
    ids: 0,
    ver: 0,
    brushes: [],
    p: { pos: [0, 0, HULL[2]], prev: null, vel: [0, 0, 0], yaw: 0, pitch: 0, ground: null, buf: 0 },
    over: null, // surf: 'fell'
    far: 0, // farthest x reached
    top: 0, // top speed (horizontal)
    jumps: 0,
    land: 0, // 1 on a landing, fades (drawing)
    cp: null, // KZ checkpoint { pos, yaw, pitch, pad (brush id), stage (pad number) }
    tps: 0, // falls back to the checkpoint
    flash: 0, // 1 on a teleport / checkpoint, fades
    note: null, // { t, text } for the page
    gen: null,
  }
  if (mode === 'surf') surfStart(g)
  else kzStart(g)
  g.p.prev = g.p.pos
  g.p.ground = null
  categorize(g, g.p)
  extend(g)
  return g
}

export const speedOf = (g) => Math.hypot(g.p.vel[0], g.p.vel[1])
export const meters = (x) => Math.max(0, Math.floor(x * 0.0254))

// The floor under the player: the lowest point of what is built around this x (gaps included).
function floorNear(g) {
  const x = g.p.pos[0]
  let low = Infinity
  for (const b of g.brushes) if (b.min[0] - 1500 < x && b.max[0] + 1500 > x) low = Math.min(low, g.mode === 'kz' ? b.max[2] : b.min[2])
  return low
}

// Facing a pad's arrows (the way on), else as you are; looking a little down, so the arrows show.
const PAD_PITCH = -0.3
const padYaw = (b, yaw) => (b.arrow ? Math.atan2(b.arrow[1], b.arrow[0]) : yaw)
const onPad = (b) => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2] + HULL[2]]

// Parkour: rebuild a saved course (same seed = same course) up to its checkpoint pad and stand there. False when that
// pad isn't there (old or broken save).
export function resumeAt(g, pad) {
  while (g.ids <= pad && g.ids < 200000) kzNext(g)
  const b = g.brushes.find((q) => q.id === pad && q.kind === 'pad')
  if (!b) return false
  if (g.gen.last === b) kzNext(g) // the block after it points its arrows
  const p = g.p
  p.pos = onPad(b)
  p.prev = p.pos
  p.vel = [0, 0, 0]
  p.yaw = padYaw(b, 0)
  p.pitch = PAD_PITCH
  g.cp = { pos: p.pos, yaw: p.yaw, pitch: PAD_PITCH, pad: b.id, stage: b.stage }
  g.far = p.pos[0]
  p.ground = null
  categorize(g, p)
  g.on = p.ground
  extend(g)
  return true
}

export function teleport(g, text = 'Back to checkpoint') {
  const p = g.p
  p.pos = g.cp.pos
  p.prev = p.pos
  p.vel = [0, 0, 0]
  p.yaw = g.cp.yaw
  p.pitch = g.cp.pitch
  p.buf = 0
  p.ground = null
  categorize(g, p)
  g.on = p.ground
  g.tps++
  g.flash = 1
  g.note = { t: g.t, text }
}

// One frame: look, then fixed ticks for dt. input: { fwd, side, turn, look, lookY, jump (fresh press) }.
export function step(g, input, dt) {
  if (g.over) return
  const p = g.p
  p.yaw += (input.look || 0) + (input.turn || 0) * TURN * dt
  p.pitch = clamp(p.pitch + (input.lookY || 0), -1.53, 1.53)
  if (input.jump) p.buf = JUMP_BUF
  g.acc = Math.min(g.acc + dt, 0.1)
  while (g.acc >= TICK) {
    g.acc -= TICK
    tick(g, input)
    g.far = Math.max(g.far, p.pos[0])
    g.top = Math.max(g.top, speedOf(g))
    // Stage pad: landing on a new one saves a checkpoint there.
    if (g.mode === 'kz' && p.ground?.kind === 'pad' && p.ground.id > g.cp.pad) {
      const b = p.ground
      g.cp = { pos: onPad(b), yaw: padYaw(b, p.yaw), pitch: PAD_PITCH, pad: b.id, stage: b.stage }
      g.flash = 1
      g.note = { t: g.t, text: 'Checkpoint' }
    }
    if (p.pos[2] < floorNear(g) - (g.mode === 'kz' ? 360 : 500)) {
      if (g.mode === 'surf') {
        g.over = 'fell'
        break
      }
      teleport(g, 'Fell: back to checkpoint')
    }
  }
  g.land = Math.max(0, g.land - dt * 4)
  g.flash = Math.max(0, g.flash - dt * 2.5)
  extend(g)
}

// Eye position between the last two ticks (the frame lands between them).
export function eyeOf(g) {
  const p = g.p
  const k = g.acc / TICK
  const a = p.prev || p.pos
  return [a[0] + (p.pos[0] - a[0]) * k, a[1] + (p.pos[1] - a[1]) * k, a[2] + (p.pos[2] - a[2]) * k + EYE]
}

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
