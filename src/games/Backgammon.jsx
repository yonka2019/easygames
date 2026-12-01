import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useGame } from '../components/GameFrame'
import { Button, EASE, Kbd, Swap, useEnter } from '../components/ui'
import { BoardBar, SQ_DARK, SQ_LIGHT, useGridNav, usePc, usePcTurn } from './boardKit'
import { bgApply, bgDice, bgNew, bgNext, bgPips } from './backgammonLogic'

// Backgammon vs the PC. You roll first and bring your checkers round to the bottom right, then off.
// Single game, no doubling cube. Score = your turns when you win (fewer is better).

// Board = 14 columns x 12 checker heights: 6 points, bar, 6 points, tray; 5 rows per half + 2 for the dice.
const COLS = 14
const ROWS = 12
// Spots: 0-23 = points (rules index), then the bars and the trays.
const YOUR_BAR = 24
const PC_BAR = 25
const YOUR_OFF = 26
const PC_OFF = 27
// Rules index (bar / off depend on the player) -> spot.
const spot = (p, loc) => (loc >= 0 && loc < 24 ? loc : p === 1 ? (loc === 24 ? YOUR_BAR : YOUR_OFF) : loc < 0 ? PC_BAR : PC_OFF)

// Cell (2 rows x 14 columns, top row first) -> spot.
const CELLS = Array.from({ length: COLS * 2 }, (_, i) => {
  const c = i % COLS
  if (i < COLS) return c < 6 ? 12 + c : c === 6 ? PC_BAR : c < 13 ? 11 + c : PC_OFF
  return c < 6 ? 11 - c : c === 6 ? YOUR_BAR : c < 13 ? 12 - c : YOUR_OFF
})
const CELL_OF = []
CELLS.forEach((sp, i) => (CELL_OF[sp] = i))

// Where checker `k` of `n` on a spot sits, in checker sizes. Tall stacks squeeze; bars grow from the middle.
function slot(sp, k, n) {
  const cell = CELL_OF[sp]
  const d = sp < 24 ? k * (n > 5 ? 4 / (n - 1) : 1) : sp < YOUR_OFF ? 4 - k * (n > 4 ? 3 / (n - 1) : 1) : k * (3 / 14) // tray: 15 fit in 4 rows, the count shows in the 5th
  return { x: cell % COLS, y: cell < COLS ? d : ROWS - 1 - d }
}

const die = () => 1 + Math.floor(Math.random() * 6)
const isMine = (id) => id < 15

// `at` = checker ids per spot (stack order). Ids follow their checkers, so a move is a slide.
function fresh() {
  const at = Array.from({ length: 28 }, () => [])
  let mine = 0
  let pcs = 15
  bgNew().pts.forEach((n, i) => {
    for (let k = 0; k < Math.abs(n); k++) at[i].push(n > 0 ? mine++ : pcs++)
  })
  // phase: roll | move | pass (rolled, nothing fits) | end (turn played) | over
  return { at, turn: 1, phase: 'roll', dice: null, left: [], rolls: 0, turns: 0, over: 0, plan: null, ask: null, last: -1 }
}

const toS = (at) => ({
  pts: at.slice(0, 24).map((st) => (st.length ? (isMine(st[0]) ? st.length : -st.length) : 0)),
  bar: [at[YOUR_BAR].length, at[PC_BAR].length],
  off: [at[YOUR_OFF].length, at[PC_OFF].length],
})

// Stacks after `p` plays `m` (a hit checker goes to its bar).
function shift(at, p, m) {
  const next = at.slice()
  const from = spot(p, m.from)
  const to = spot(p, m.to)
  const id = next[from].at(-1)
  next[from] = next[from].slice(0, -1)
  if (to < 24 && next[to].length === 1 && isMine(next[to][0]) !== (p === 1)) {
    const bar = p === 1 ? PC_BAR : YOUR_BAR
    next[bar] = [...next[bar], next[to][0]]
    next[to] = []
  }
  next[to] = [...next[to], id]
  return { at: next, id }
}

const without = (dice, d) => {
  const k = dice.indexOf(d)
  return dice.filter((_, i) => i !== k)
}

// Spots the checker on `from` can reach this turn -> the moves that get it there (fewest dice first).
function reach(s, left, from) {
  const out = new Map()
  let level = [{ s, left, loc: from, path: [] }]
  while (level.length) {
    const deeper = []
    for (const n of level) {
      for (const m of bgNext(n.s, 1, n.left)) {
        const to = spot(1, m.to)
        if (m.from !== n.loc || out.has(to)) continue
        const path = [...n.path, m]
        out.set(to, path)
        if (m.to >= 0 && n.left.length > 1) deeper.push({ s: bgApply(n.s, 1, m), left: without(n.left, m.d), loc: m.to, path })
      }
    }
    level = deeper
  }
  return out
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }

function Die({ v, used, delay }) {
  const reduce = useReducedMotion()
  // Tumble: random faces while the die spins in, then the rolled one.
  const [face, setFace] = useState(() => (reduce ? v : die()))
  useEffect(() => {
    if (reduce) return
    let n = 0
    const id = setInterval(() => {
      if (++n < 7) return setFace(die())
      setFace(v)
      clearInterval(id)
    }, 70)
    return () => clearInterval(id)
  }, [v, reduce])
  return (
    <motion.span
      role="img"
      aria-label={`Die ${v}${used ? ', played' : ''}`}
      initial={{ opacity: 0, scale: 0.4, rotate: -360, y: '-70%' }}
      animate={{ opacity: used ? 0.3 : 1, scale: 1, rotate: 0, y: 0 }}
      transition={{ type: 'spring', stiffness: 170, damping: 15, delay, opacity: { duration: 0.2, delay: used ? 0 : delay } }}
      className="relative aspect-square h-[62%] rounded-[20%] bg-ink"
    >
      {/* Inset, not padding: a % padding would follow the parent's width, not the die's. */}
      <span className="absolute inset-[15%] grid grid-cols-3 grid-rows-3 gap-[8%]">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={`rounded-full ${PIPS[face].includes(i) ? 'bg-bg' : ''}`} />
        ))}
      </span>
    </motion.span>
  )
}

// Dice of one roll; the ones already played dim.
function Dice({ dice, left }) {
  const rest = [...left]
  return (
    <motion.div exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.15, ease: EASE }} className="flex size-full items-center justify-center gap-[5%]">
      {dice.map((v, i) => {
        const k = rest.indexOf(v)
        if (k >= 0) rest.splice(k, 1)
        return <Die key={i} v={v} used={k < 0} delay={i * 0.06} />
      })}
    </motion.div>
  )
}

// Whole class names (Tailwind reads them from the source as written).
const DISC = 'shadow-[inset_0_-3px_0_rgb(0_0_0/0.22),inset_0_0_0_2px_rgb(0_0_0/0.12)]'
const DISC_PICK = 'scale-110 shadow-[inset_0_-3px_0_rgb(0_0_0/0.22),inset_0_0_0_2px_rgb(0_0_0/0.12),0_0_0_3px_var(--text)]'

export default function Backgammon() {
  const { report, ended, variant } = useGame()
  const think = usePc('backgammon')
  const nav = useGridNav(COLS, CELLS.length, CELL_OF[5])
  const [g, setG] = useState(fresh)
  const live = useRef(g) // the game right now: timers and keys must not act on an old board
  const [sel, setSel] = useState(null) // spot of the picked checker
  const [game, setGame] = useState(0)
  const [isNew, setIsNew] = useState(false)
  const ringAt = useRef(0)
  const was = useRef(new Map()) // checker id -> where it sat last render, its slide time, its move count

  const put = (next) => {
    live.current = next
    setG(next)
  }

  const roll = (p) => {
    const g = live.current
    if (g.over || g.turn !== p || g.phase !== 'roll') return
    const dice = bgDice([die(), die()])
    const s = toS(g.at)
    const can = bgNext(s, p, dice).length > 0
    put({ ...g, dice, left: dice, rolls: g.rolls + 1, phase: can ? 'move' : 'pass', turns: g.turns + (p === 1 ? 1 : 0), plan: null, ask: p === 2 && can ? { s, dice } : null })
    setSel(p === 1 && can && g.at[YOUR_BAR].length ? YOUR_BAR : null)
  }

  // Plays `seq` for `p`. `plan` = what the PC still has to play this turn.
  const step = (p, seq, plan = null) => {
    const g = live.current
    if (g.over || g.turn !== p || g.phase !== 'move') return
    let { at, left, last } = g
    for (const m of seq) {
      const r = shift(at, p, m)
      at = r.at
      last = r.id
      left = without(left, m.d)
    }
    const s = toS(at)
    const over = s.off[p - 1] === 15 ? p : 0
    const done = plan ? !plan.length : !left.length || !bgNext(s, p, left).length
    if (over === 1) setIsNew(report(g.turns).isNew)
    else if (over) ended()
    put({ ...g, at, left, last, over, plan, phase: over ? 'over' : done ? 'end' : 'move' })
    setSel(!over && !done && p === 1 && at[YOUR_BAR].length ? YOUR_BAR : null) // a checker on the bar must enter first
  }

  const pass = () => {
    const g = live.current
    if (g.over) return
    put({ ...g, turn: 3 - g.turn, phase: 'roll', dice: null, left: [], plan: null, ask: null })
    setSel(null)
  }

  // Everything that happens by itself: the PC's roll and its moves one by one, a pass, the end of a turn.
  useEffect(() => {
    let ms = 0
    let run = null
    if (g.phase === 'roll' && g.turn === 2) [ms, run] = [700, () => roll(2)]
    else if (g.phase === 'pass') [ms, run] = [1400, pass]
    else if (g.phase === 'end') [ms, run] = [600, pass]
    else if (g.phase === 'move' && g.turn === 2 && g.plan?.length) [ms, run] = [760, () => step(2, [g.plan[0]], g.plan.slice(1))]
    if (!run) return
    const id = setTimeout(run, ms)
    return () => clearTimeout(id)
  }, [g]) // eslint-disable-line react-hooks/exhaustive-deps

  usePcTurn(g.turn === 2 && g.phase === 'move' && !g.plan, think, g.ask, variant, (seq) => (seq?.length ? put({ ...live.current, plan: seq }) : pass()), 700)

  const newGame = useCallback(() => {
    live.current = fresh()
    was.current = new Map()
    setG(live.current)
    setSel(null)
    setIsNew(false)
    setGame((n) => n + 1)
  }, [])
  useEnter(newGame, !!g.over)

  const s = useMemo(() => toS(g.at), [g.at])
  const mine = g.turn === 1 && g.phase === 'move'
  const legal = useMemo(() => (mine ? bgNext(s, 1, g.left) : []), [mine, s, g.left])
  const movable = useMemo(() => new Set(legal.map((m) => spot(1, m.from))), [legal])
  const targets = useMemo(() => (mine && sel != null ? reach(s, g.left, sel) : new Map()), [mine, s, g.left, sel])

  const click = (sp) => {
    if (!mine) return
    if (targets.has(sp)) return step(1, targets.get(sp))
    if (g.at[YOUR_BAR].length) return // the bar checker stays picked
    setSel(movable.has(sp) && sp !== sel ? sp : null)
  }

  // Space rolls, Esc drops the pick.
  const keys = useRef(null)
  keys.current = { roll: () => roll(1), drop: () => !live.current.at[YOUR_BAR].length && setSel(null) }
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return
      const g = live.current
      if (e.code === 'Space' && g.turn === 1 && g.phase === 'roll' && !g.over) {
        e.preventDefault()
        keys.current.roll()
      } else if (e.key === 'Escape') keys.current.drop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Fixed DOM order (by id): a node React re-inserts loses its CSS transition, so the slide would be skipped.
  const discs = []
  g.at.forEach((st, sp) => {
    st.forEach((id, k) => {
      const tip = k === st.length - 1
      discs.push({ id, ...slot(sp, k, st.length), z: k + 1, pick: mine && tip && sp === sel, hint: mine && tip && sel == null && movable.has(sp) })
    })
  })
  discs.sort((a, b) => a.id - b.id)
  // Slide time grows with the distance (a fixed 300ms made a cross-board move look like a jump).
  // A real move, not a stack squeezing, also lifts the checker (`hops` re-keys the lift animation).
  for (const d of discs) {
    const w = was.current.get(d.id)
    const far = w ? Math.hypot(d.x - w.x, d.y - w.y) : 0
    d.ms = far ? Math.min(820, Math.round(320 + far * 45)) : (w?.ms ?? 320)
    d.hops = (w?.hops ?? 0) + (far > 0.95 ? 1 : 0)
    was.current.set(d.id, { x: d.x, y: d.y, ms: d.ms, hops: d.hops })
  }
  // Landing markers: the next free place on each lit spot (on top of a blot it hits).
  const marks = [...targets.keys()].map((sp) => {
    const st = g.at[sp]
    const n = st.length && !isMine(st[0]) ? 0 : st.length
    return { sp, ...slot(sp, n, n + 1) }
  })

  let text = sel != null ? 'Pick a lit point.' : 'Your move.'
  let tone = 'text-muted'
  if (g.over === 1) [text, tone] = [`You win in ${g.turns} turns.${isNew ? ' New best.' : ''}`, 'text-accent']
  else if (g.over) [text, tone] = ['PC wins.', 'text-danger']
  else if (g.phase === 'pass') [text, tone] = [g.turn === 1 ? 'No moves. Turn passes.' : 'PC has no moves.', 'text-ink']
  else if (g.turn === 2) text = g.phase === 'roll' ? 'PC rolls…' : g.plan ? 'PC moves.' : 'PC is thinking…'
  else if (g.phase === 'end') text = 'PC rolls…'
  else if (g.phase === 'roll') text = 'Your turn. Roll the dice.'

  if (nav.ring >= 0) ringAt.current = nav.ring

  const cell = (sp, i) => {
    const c = i % COLS
    const n = g.at[sp].length
    const lit = targets.has(sp)
    const name = sp < 24 ? `Point ${sp + 1}` : sp === YOUR_BAR ? 'Your bar' : sp === PC_BAR ? 'PC bar' : sp === YOUR_OFF ? 'Your tray' : 'PC tray'
    const tray = sp >= YOUR_OFF
    return (
      <button
        key={i}
        type="button"
        {...nav.cell(i)}
        onClick={() => click(sp)}
        aria-label={`${name}${n ? `, ${n} ${isMine(g.at[sp][0]) ? 'yours' : 'PC'}` : ''}${lit ? ', move here' : ''}`}
        className={`relative ${sp < 24 ? '' : tray ? 'border-l border-line bg-bg/60' : 'border-x border-line bg-surface-2'} ${mine && (lit || movable.has(sp)) ? 'cursor-pointer' : 'cursor-default'}`}
      >
        {sp < 24 && (
          <span
            className={`absolute inset-x-[5%] inset-y-0 ${sp % 2 ? SQ_LIGHT : SQ_DARK}`}
            style={{ clipPath: i < COLS ? 'polygon(0 0, 100% 0, 50% 100%)' : 'polygon(50% 0, 0 100%, 100% 100%)' }}
          />
        )}
        <span className={`absolute inset-0 bg-accent/20 transition-opacity duration-200 ${lit ? 'opacity-100' : 'opacity-0'}`} />
        {tray && <span className={`num absolute inset-x-0 text-center text-[10px] leading-none text-muted sm:text-xs ${i < COLS ? 'bottom-1' : 'top-1'}`}>{n || ''}</span>}
      </button>
    )
  }

  return (
    <div className="mx-auto max-w-[640px]">
      <BoardBar locked={g.turns > 0 && !g.over} moves={g.turns} label="Turns" onNew={newGame} />
      <Swap k={game}>
        <div className="relative aspect-[14/12] overflow-hidden rounded-xl border border-line bg-surface" onKeyDown={nav.onKeyDown}>
          <div className="absolute inset-0 grid grid-cols-14 grid-rows-[5fr_2fr_5fr]">
            {CELLS.slice(0, COLS).map((sp, i) => cell(sp, i))}
            <div className="col-span-full grid grid-cols-14">
              <div className="col-span-6">
                <AnimatePresence>{g.turn === 2 && g.dice && <Dice key={g.rolls} dice={g.dice} left={g.left} />}</AnimatePresence>
              </div>
              <div className="border-x border-line bg-surface-2" />
              <div className="col-span-6">
                <AnimatePresence mode="wait">
                  {g.turn === 1 && g.phase === 'roll' ? (
                    <motion.div
                      key="roll"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.15, ease: EASE }}
                      className="grid size-full place-items-center"
                    >
                      <Button onClick={() => roll(1)} className="h-9 px-5">
                        Roll
                      </Button>
                    </motion.div>
                  ) : (
                    g.turn === 1 && g.dice && <Dice key={g.rolls} dice={g.dice} left={g.left} />
                  )}
                </AnimatePresence>
              </div>
              <div className="border-l border-line bg-bg/60" />
            </div>
            {CELLS.slice(COLS).map((sp, i) => cell(sp, i + COLS))}
          </div>

          <div className="pointer-events-none absolute inset-0">
            {discs.map((d) => (
              <div
                key={d.id}
                className="absolute left-0 top-0 h-[8.3333%] w-[7.1429%] p-[0.5%] transition-[translate] ease-[cubic-bezier(0.45,0,0.2,1)]"
                style={{ translate: `${d.x * 100}% ${d.y * 100}%`, zIndex: d.id === g.last ? 40 : d.z, transitionDuration: `${d.ms}ms` }}
              >
                <span key={d.hops} className={`block size-full ${d.hops ? 'hop' : ''}`} style={{ '--hop': `${d.ms}ms` }}>
                  <span
                    className={`grid size-full place-items-center rounded-full transition-[scale,box-shadow] duration-200 ${isMine(d.id) ? 'bg-accent' : 'bg-danger'} ${d.pick ? DISC_PICK : DISC}`}
                  >
                    <span className={`size-1/4 rounded-full bg-accent-ink transition-opacity duration-200 ${d.hint ? 'opacity-60' : 'opacity-0'}`} />
                  </span>
                </span>
              </div>
            ))}
            <AnimatePresence>
              {marks.map((m) => (
                <motion.span
                  key={m.sp}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="absolute left-0 top-0 z-50 h-[8.3333%] w-[7.1429%] p-[1.1%]"
                  style={{ translate: `${m.x * 100}% ${m.y * 100}%` }}
                >
                  <span className="block size-full rounded-full border-2 border-dashed border-ink bg-accent/40" />
                </motion.span>
              ))}
            </AnimatePresence>
          </div>

          <span
            data-focus-ring
            aria-hidden="true"
            className={`pointer-events-none absolute z-[60] h-[41.6667%] w-[7.1429%] rounded-md shadow-[inset_0_0_0_2px_var(--text),inset_0_0_0_4px_var(--bg)] transition-opacity duration-150 ${nav.ring >= 0 ? 'opacity-100' : 'opacity-0'}`}
            style={{ left: `${((ringAt.current % COLS) * 100) / COLS}%`, top: ringAt.current < COLS ? 0 : '58.3333%' }}
          />
        </div>
      </Swap>

      <div className="mt-4 h-7 text-center">
        <Swap k={`${game}:${text}`}>
          <span className={tone}>{text}</span>
        </Swap>
      </div>
      <p className="num mt-1 text-center text-xs text-muted">
        Pips: You {bgPips(s, 1)} · PC {bgPips(s, 2)}
      </p>

      <p className="mt-6 text-center text-sm text-muted">
        <Kbd>Space</Kbd> = roll. Click a checker, then a lit point. Bring all 15 home, then off.{g.over ? ' Enter = new game.' : ''}
      </p>
    </div>
  )
}
