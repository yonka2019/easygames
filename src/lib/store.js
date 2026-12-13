// Scores live in localStorage only. Every access is guarded: storage can be blocked or empty.
const KEY = 'easygame:v1'

// Anything but a plain object (corrupt or foreign data) reads as empty, so a save never throws.
function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY))
    return v && typeof v === 'object' && !Array.isArray(v) ? migrate(v) : {}
  } catch {
    return {}
  }
}

// v2.2: Casino modes became standalone games. "casino:<mode>" scores move to "<mode>" (once).
// v2.9: Bug hunt's maze scores levels now (slot "bughunt:mazes"); the old "bughunt:maze" times are dropped.
// v2.10: Bug hunt's arena scores the top wave (slot "bughunt:arena"); the old "bughunt:survival" kills are dropped.
// v2.10.1: Parkour keeps no checkpoint between visits any more; the "_parkour" save of v2.10.0 is dropped.
function migrate(data) {
  const old = Object.keys(data).filter((k) => k.startsWith('casino:'))
  const gone = ['bughunt:maze', 'bughunt:survival', '_parkour'].filter((k) => k in data)
  if (gone.length) {
    for (const k of gone) delete data[k]
    if (!old.length) write(data)
  }
  if (!old.length) return data
  for (const k of old) {
    const id = k.slice('casino:'.length)
    if (!(id in data)) data[id] = data[k]
    delete data[k]
  }
  write(data)
  return data
}

// Kept by resetAll: play state, not a score (today's Word guess stays done).
const KEEP = ['_wordDaily', '_checkersRules', '_bughuntCam'] // kept by Reset; not scores

function write(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {}
}

const slot = (id, variant) => (variant ? `${id}:${variant}` : id)

export function getBest(id, variant) {
  return read()[slot(id, variant)]?.best ?? null
}

// Saves value if it beats the stored best. Returns { best, isNew }.
export function submitScore(id, variant, value, better = 'high') {
  const data = read()
  const key = slot(id, variant)
  const prev = data[key]?.best ?? null
  const isNew = prev === null || (better === 'high' ? value > prev : value < prev)
  const plays = (data[key]?.plays ?? 0) + 1
  data[key] = { best: isNew ? value : prev, plays }
  write(data)
  return { best: isNew ? value : prev, isNew }
}

// Live record (a run that never ends, Parkour): raises the best only, no play counted. Returns { best, isNew }.
export function raiseBest(id, variant, value, better = 'high') {
  const data = read()
  const key = slot(id, variant)
  const prev = data[key]?.best ?? null
  const isNew = prev === null || (better === 'high' ? value > prev : value < prev)
  if (!isNew) return { best: prev, isNew }
  data[key] = { best: value, plays: data[key]?.plays ?? 0 }
  write(data)
  return { best: value, isNew }
}

export function getValue(name, fallback) {
  return read()[`_${name}`] ?? fallback
}

export function setValue(name, value) {
  const data = read()
  data[`_${name}`] = value
  write(data)
}

export function clearValue(name) {
  const data = read()
  if (!(`_${name}` in data)) return
  delete data[`_${name}`]
  write(data)
}

// Progress, not a score: Reset clears it, but on its own it does not show the Reset button. Bug hunt also has its own
// "Reset checkpoint" for it (the maze level).
const PROGRESS = ['_bughuntLevel']

// True when any score is stored (any mode's score, streaks).
export function hasScores() {
  return Object.keys(read()).some((k) => !KEEP.includes(k) && !PROGRESS.includes(k))
}

export function resetAll() {
  const data = read()
  write(Object.fromEntries(KEEP.filter((k) => k in data).map((k) => [k, data[k]])))
}
