import { useCallback, useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { useGame } from '../components/GameFrame'
import { Button, EASE, Segmented } from '../components/ui'

// Shared bits for the board games (Chess, Checkers, Four in a row, Backgammon): level picker, PC worker, grid keys.

export const LEVELS = [
  { value: 'easy', label: 'Easy' },
  { value: 'normal', label: 'Normal' },
  { value: 'hard', label: 'Hard' },
]

export { SQ_DARK, SQ_LIGHT } from './chessPieces'

// Piece slides on an 8x8 board (Chess, Checkers). Time grows with the distance: ≈255ms for 1 square, 600ms
// across the board, ease-in-out (SLIDE). A fixed 300ms expo-out slide was 73% done in 3 frames: it read as a jump.
export const sqDist = (a, b) => Math.hypot((a & 7) - (b & 7), (a >> 3) - (b >> 3))
export const slideMs = (squares) => Math.min(600, Math.round(200 + 55 * squares))
export const SLIDE = 'transition-[translate] ease-[cubic-bezier(0.45,0,0.2,1)]'

// Sets `ms` on each piece ({ id, sq }): its slide time from where it sat last render. `was` = useRef(new Map()).
// Unmoved pieces keep their last time (StrictMode renders twice; the second render must match the first).
export function timeSlides(was, pieces) {
  for (const pc of pieces) {
    const w = was.current.get(pc.id)
    const far = w ? sqDist(pc.sq, w.sq) : 0
    pc.ms = far ? slideMs(far) : (w?.ms ?? slideMs(1))
    was.current.set(pc.id, { sq: pc.sq, ms: pc.ms })
  }
}

// Exit of a taken piece: fades as the taker arrives (`custom` on AnimatePresence = the taker's slide ms).
export const TAKEN = {
  gone: (ms = 0) => ({ opacity: 0, scale: 0.4, transition: { duration: 0.25, ease: EASE, delay: ms / 2000 } }),
}

// Asks the board worker for the PC's move: think(state, level) -> Promise<move>. Only the latest question resolves.
export function usePc(game) {
  const worker = useRef(null)
  const ask = useRef({ id: 0, done: null })
  useEffect(() => {
    const w = new Worker(new URL('./boardWorker.js', import.meta.url), { type: 'module' })
    w.onmessage = (e) => {
      if (e.data.id === ask.current.id) ask.current.done?.(e.data.move)
    }
    worker.current = w
    return () => w.terminate()
  }, [])
  return useCallback(
    (state, level) =>
      new Promise((resolve) => {
        ask.current = { id: ask.current.id + 1, done: resolve }
        worker.current.postMessage({ id: ask.current.id, game, state, level })
      }),
    [game],
  )
}

// While `active`, gets the PC's move for `state` and hands it to `onMove` (never sooner than `minMs`,
// so a fast answer still reads as a turn). A change of state or a new game drops the old answer.
export function usePcTurn(active, think, state, level, onMove, minMs = 600) {
  const reduce = useReducedMotion()
  const done = useRef(onMove)
  done.current = onMove
  useEffect(() => {
    if (!active) return
    let live = true
    let timer
    const t0 = performance.now()
    think(state, level).then((move) => {
      if (!live) return
      timer = setTimeout(() => live && done.current(move), Math.max(0, (reduce ? 200 : minMs) - (performance.now() - t0)))
    })
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [active, think, state, level, reduce, minMs])
}

// Top row of a board game: level picker (locked mid-game), move count (`label` names it), `extra` (e.g. a Rules button), new game.
export function BoardBar({ locked, moves, onNew, extra, label = 'Moves' }) {
  const { variant, setVariant } = useGame()
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className={`transition-opacity duration-200 ${locked ? 'pointer-events-none opacity-50' : ''}`}>
        <Segmented label="Level" options={LEVELS} value={variant} onChange={(v) => !locked && setVariant(v)} />
      </div>
      <div className="flex items-center gap-3 sm:gap-4">
        <span className="text-sm text-muted">
          {label} <span className="num ml-1 inline-block min-w-[2ch] text-ink">{moves}</span>
        </span>
        {extra}
        <Button variant="ghost" onClick={onNew}>
          New game
        </Button>
      </div>
    </div>
  )
}

// Roving tabindex over a grid of `[data-i]` cells: one Tab stop, arrows move, Home/End = row edge.
export function useGridNav(cols, count, start = 0) {
  const [cur, setCur] = useState(start)
  const [keys, setKeys] = useState(false) // a cell holds keyboard focus (not a mouse click)
  const onKeyDown = (e) => {
    const i = Number(e.target.dataset?.i)
    if (Number.isNaN(i)) return
    const r = Math.floor(i / cols)
    const c = i % cols
    const n = {
      ArrowUp: r > 0 ? i - cols : i,
      ArrowDown: i + cols < count ? i + cols : i,
      ArrowLeft: c > 0 ? i - 1 : i,
      ArrowRight: c < cols - 1 ? i + 1 : i,
      Home: r * cols,
      End: r * cols + cols - 1,
    }[e.key]
    if (n === undefined) return
    e.preventDefault()
    setCur(n)
    e.currentTarget.querySelector(`[data-i="${n}"]`)?.focus()
  }
  // Props for cell `i`. The native outline is off: neighbours and the piece layer paint over it; FocusRing replaces it.
  const cell = (i) => ({
    'data-i': i,
    tabIndex: i === cur ? 0 : -1,
    style: { outline: 'none' },
    onFocus: (e) => {
      setCur(i)
      setKeys(e.target.matches(':focus-visible'))
    },
    onBlur: () => setKeys(false),
  })
  return { cur, setCur, onKeyDown, cell, ring: keys ? cur : -1 }
}

// Keyboard focus marker for an 8-column board, drawn above the pieces. `at` = cell index, or -1 when hidden.
export function FocusRing({ at }) {
  const last = useRef(0)
  if (at >= 0) last.current = at
  return (
    <span
      data-focus-ring
      aria-hidden="true"
      className={`pointer-events-none absolute left-0 top-0 z-20 h-[12.5%] w-[12.5%] shadow-[inset_0_0_0_2px_var(--text),inset_0_0_0_4px_var(--bg)] transition-opacity duration-150 ${at >= 0 ? 'opacity-100' : 'opacity-0'}`}
      style={{ translate: `${(last.current & 7) * 100}% ${(last.current >> 3) * 100}%` }}
    />
  )
}
