// Backgammon rules + PC player. Pure, no React (runs in the worker and in plain Node).
// State s = { pts, bar, off }. pts[0..23]: > 0 = player 1 checkers, < 0 = player 2. bar/off = [p1, p2].
// Player 1 moves down the indexes (home 0-5), enters from 24, bears off to -1.
// Player 2 moves up (home 18-23), enters from -1, bears off to 24.
// A move = { from, to, d } in board indexes. `pos` = a player's own distance to bearing off (1-24, bar 25, off 0).

const at = (p, pos) => (p === 1 ? pos - 1 : 24 - pos)
const posOf = (p, i) => (p === 1 ? i + 1 : 24 - i)
const sign = (p) => (p === 1 ? 1 : -1)

export function bgNew() {
  const pts = Array(24).fill(0)
  for (const [pos, n] of [[24, 2], [13, 5], [8, 3], [6, 5]]) {
    pts[at(1, pos)] = n
    pts[at(2, pos)] = -n
  }
  return { pts, bar: [0, 0], off: [0, 0] }
}

// The dice a roll gives: doubles play four times.
export const bgDice = ([a, b]) => (a === b ? [a, a, a, a] : [a, b])

export function bgPips(s, p) {
  let n = s.bar[p - 1] * 25
  for (let i = 0; i < 24; i++) if (s.pts[i] * sign(p) > 0) n += Math.abs(s.pts[i]) * posOf(p, i)
  return n
}

// Furthest checker from home (25 = on the bar, 0 = all off).
function back(s, p) {
  if (s.bar[p - 1]) return 25
  for (let pos = 24; pos >= 1; pos--) if (s.pts[at(p, pos)] * sign(p) > 0) return pos
  return 0
}

// Every way to play one die, ignoring the "use both dice" rules.
export function bgSingles(s, p, d) {
  const sg = sign(p)
  const out = []
  const open = (pos) => s.pts[at(p, pos)] * sg >= -1 // fewer than two opponents
  if (s.bar[p - 1]) {
    if (open(25 - d)) out.push({ from: at(p, 25), to: at(p, 25 - d), d })
    return out
  }
  const high = back(s, p)
  for (let pos = high; pos >= 1; pos--) {
    if (s.pts[at(p, pos)] * sg <= 0) continue
    const to = pos - d
    if (to >= 1) {
      if (open(to)) out.push({ from: at(p, pos), to: at(p, to), d })
    } else if (high <= 6 && (to === 0 || pos === high)) out.push({ from: at(p, pos), to: at(p, 0), d })
  }
  return out
}

export function bgApply(s, p, m) {
  const sg = sign(p)
  const pts = s.pts.slice()
  const bar = s.bar.slice()
  const off = s.off.slice()
  if (m.from === at(p, 25)) bar[p - 1]--
  else pts[m.from] -= sg
  if (m.to === at(p, 0)) off[p - 1]++
  else {
    if (pts[m.to] === -sg) {
      pts[m.to] = 0
      bar[2 - p]++ // hit
    }
    pts[m.to] += sg
  }
  return { pts, bar, off }
}

const keyOf = (s) => `${s.pts.join(',')}|${s.bar}|${s.off}`

// All end positions of a turn. Each: { seq, s }. Same (position, dice left) is walked once.
function finals(s, p, dice) {
  const seen = new Set()
  const out = new Map()
  const walk = (cur, left, seq) => {
    let moved = false
    for (let k = 0; k < left.length; k++) {
      const d = left[k]
      if (left.indexOf(d) !== k) continue
      const rest = left.slice(0, k).concat(left.slice(k + 1))
      for (const m of bgSingles(cur, p, d)) {
        moved = true
        const next = bgApply(cur, p, m)
        const key = `${keyOf(next)}|${rest.join('')}`
        if (seen.has(key)) continue
        seen.add(key)
        walk(next, rest, seq.concat(m))
      }
    }
    if (moved) return
    const key = keyOf(cur)
    const old = out.get(key)
    if (!old || old.seq.length < seq.length) out.set(key, { seq, s: cur })
  }
  walk(s, dice, [])
  return [...out.values()]
}

// Legal turns: as many dice as possible; when only one of two can be played, the higher one.
export function bgTurns(s, p, dice) {
  let list = finals(s, p, dice)
  const best = Math.max(...list.map((t) => t.seq.length))
  if (!best) return []
  list = list.filter((t) => t.seq.length === best)
  if (best === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const hi = Math.max(dice[0], dice[1])
    if (list.some((t) => t.seq[0].d === hi)) list = list.filter((t) => t.seq[0].d === hi)
  }
  return list
}

const depth = (s, p, dice) => (dice.length ? Math.max(...finals(s, p, dice).map((t) => t.seq.length)) : 0)

// Legal single moves right now, mid-turn included (`dice` = the dice still unplayed).
export function bgNext(s, p, dice) {
  const best = depth(s, p, dice)
  if (!best) return []
  let out = []
  dice.forEach((d, k) => {
    if (dice.indexOf(d) !== k) return
    const rest = dice.slice(0, k).concat(dice.slice(k + 1))
    for (const m of bgSingles(s, p, d)) if (1 + depth(bgApply(s, p, m), p, rest) === best) out.push(m)
  })
  if (best === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const hi = Math.max(dice[0], dice[1])
    if (out.some((m) => m.d === hi)) out = out.filter((m) => m.d === hi)
  }
  return out
}

// ---- PC ----

// Rolls out of 36 that hit a blot `n` points away (blocks ignored).
const SHOTS = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1]

// How good `s` is for `p`, who just moved (the other side rolls next).
function score(s, p) {
  const q = 3 - p
  const sg = sign(p)
  if (s.off[p - 1] === 15) return 1000
  let v = bgPips(s, q) - bgPips(s, p)
  if (back(s, p) + back(s, q) <= 25) return v + s.off[p - 1] * 2 // no contact left: a plain race
  let homeMine = 0
  let homeTheirs = 0
  for (let pos = 1; pos <= 6; pos++) {
    if (s.pts[at(p, pos)] * sg >= 2) homeMine++
    if (s.pts[at(q, pos)] * -sg >= 2) homeTheirs++
  }
  let run = 0
  for (let pos = 1; pos <= 24; pos++) {
    const n = s.pts[at(p, pos)] * sg
    if (n >= 2) {
      // A made point: home and bar points are worth most, then anchors. Primes add up.
      v += pos <= 6 ? (pos >= 4 ? 4.5 : 3) : pos <= 8 ? 2.5 : pos >= 19 ? (pos <= 21 ? 3 : 2) : 1
      if (++run > 1) v += 1.5
      if (n > 4) v -= (n - 4) * 0.8
      continue
    }
    run = 0
    if (n !== 1) continue
    // A blot: chance of a hit next roll x what the hit costs.
    const there = posOf(q, at(p, pos))
    let miss = 1
    for (let b = there + 1; b <= 25; b++) {
      const has = b === 25 ? s.bar[q - 1] > 0 : s.pts[at(q, b)] * -sg > 0
      if (has) miss *= 1 - SHOTS[b - there] / 36
    }
    v -= (1 - miss) * ((25 - pos) * 0.6 + 4 + homeTheirs * 2)
  }
  return v + s.bar[q - 1] * (2 + homeMine * 2.5)
}

const ROLLS = []
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push({ dice: bgDice([a, b]), w: a === b ? 1 : 2 })

// Average over the other side's 21 rolls, each answered with its best turn. Value is for the side that just moved.
function reply(s, q) {
  let sum = 0
  for (const r of ROLLS) {
    const turns = bgTurns(s, q, r.dice)
    let best = turns.length ? -Infinity : score(s, q)
    for (const t of turns) best = Math.max(best, score(t.s, q))
    sum += r.w * best
  }
  return -sum / 36
}

// The PC's turn for `dice`: a list of moves ([] = no move). Normal = best position after the turn,
// Easy = the same with 35% random turns, Hard = also weighs the answers to its top turns (time-capped).
export function bgBest({ s, dice }, level, p = 2) {
  const turns = bgTurns(s, p, dice)
  if (!turns.length) return []
  if (level === 'easy' && Math.random() < 0.35) return turns[Math.floor(Math.random() * turns.length)].seq
  const ranked = turns.map((t) => ({ t, v: score(t.s, p) })).sort((a, b) => b.v - a.v)
  if (level !== 'hard' || ranked.length === 1 || ranked[0].v >= 1000) return ranked[0].t.seq
  const end = performance.now() + 900
  let pick = ranked[0]
  let top = -Infinity
  for (const r of ranked.slice(0, 8)) {
    const v = reply(r.t.s, 3 - p)
    if (v > top) {
      top = v
      pick = r
    }
    if (performance.now() > end) break
  }
  return pick.t.seq
}
