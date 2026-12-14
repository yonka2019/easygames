import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { HeartIcon, LeafIcon, LightningIcon, MoonIcon, StarIcon, SunIcon, FlagIcon, CherriesIcon, BellIcon, DiamondIcon, NumberSevenIcon, CloverIcon } from '@phosphor-icons/react'
import { cssVar } from '../lib/util'
import { getValue } from '../lib/store'
import { CACTI, CLAUDE_ORANGE, CPX, DINO_X, GRAVITY, GROUND, H, JUMP, RUN, STAND, STAND_H, STAND_W, drawCactus, drawSprite } from '../games/claudeArt'
import { EASE, Swap } from './ui'
import { TypingDemo } from './TypingDemo'
import { PlayingCard } from '../games/cards'
import { ChessPiece, SQ_DARK, SQ_LIGHT } from '../games/chessPieces'
import { createView, palette } from '../games/bugHuntArt'
import { MAX_HP, bot, newGame, step } from '../games/bugHuntLogic'
import { BIOME_LEN, STEP, TICK, extend, follow, newRun, plan, prune, substep } from '../games/pulseLogic'
import { VIEW_H as PULSE_H, palette as pulsePalette, render as renderPulse } from '../games/pulseArt'
import { EYE as S_EYE, extend as strafeExtend, newRun as strafeRun } from '../games/strafeLogic'
import { createStrafeGL } from '../games/strafeGL'

// Looping mini previews for the home hero, one per game. All decorative (aria-hidden by the parent).
// Each runs off a tick counter that stays at 0 under reduced motion, so every demo has a static first frame.

function useTick(ms) {
  const reduce = useReducedMotion()
  const [t, setT] = useState(0)
  useEffect(() => {
    if (reduce) return
    const id = setInterval(() => setT((x) => x + 1), ms)
    return () => clearInterval(id)
  }, [ms, reduce])
  return t
}

const pct = (n, of) => `${(n / of) * 100}%`

function Top({ left, right }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="num text-accent">{left}</span>
      <span className="text-muted">{right}</span>
    </div>
  )
}

const PROBS = [['12 + 7', '19'], ['9 × 6', '54'], ['45 − 18', '27'], ['64 ÷ 8', '8'], ['13 + 29', '42']]

function MathDemo() {
  const t = useTick(220)
  const n = Math.floor(t / 10)
  const step = t % 10
  const [q, a] = PROBS[n % PROBS.length]
  const typed = a.slice(0, Math.max(0, step - 3))
  const done = step > 3 + a.length
  return (
    <div className="flex h-full flex-col">
      <Top left={`${n} solved`} right="60s" />
      <div className="grid flex-1 place-items-center">
        <Swap k={n}>
          <div className="num text-5xl tracking-tight md:text-6xl">
            {q} = <span className={`transition-colors duration-200 ${done ? 'text-accent' : 'text-ink'}`}>{typed || <span className="text-muted/50">?</span>}</span>
          </div>
        </Swap>
      </div>
    </div>
  )
}

function ReactionDemo() {
  const t = useTick(400) % 10
  const phase = t < 5 ? 'wait' : t < 7 ? 'go' : 'shown'
  const look = {
    wait: 'bg-danger/15 border-danger/40',
    go: 'bg-accent border-accent text-accent-ink',
    shown: 'bg-surface-2 border-line',
  }[phase]
  return (
    <div className={`grid h-full place-items-center rounded-lg border text-center transition-colors duration-300 ${look}`}>
      <Swap k={phase}>
        {phase === 'wait' && <span className="text-2xl font-semibold tracking-tight md:text-3xl">Wait for green</span>}
        {phase === 'go' && <span className="text-4xl font-semibold tracking-tight md:text-5xl">Click!</span>}
        {phase === 'shown' && <span className="num text-5xl text-accent md:text-6xl">231 ms</span>}
      </Swap>
    </div>
  )
}

const SPOTS = [[22, 30], [74, 24], [50, 66], [26, 74], [80, 64], [58, 36]]

function AimDemo() {
  const t = useTick(700)
  const [x, y] = SPOTS[t % SPOTS.length]
  const [px, py] = SPOTS[(t + SPOTS.length - 1) % SPOTS.length]
  return (
    <div className="dot-grid relative h-full overflow-hidden rounded-lg border border-line">
      <span className="num absolute right-3 top-3 text-sm text-muted">{30 - (t % 30)} left</span>
      {t > 0 && (
        <motion.span
          key={`hit${t}`}
          className="absolute -ml-7 -mt-7 size-14 rounded-full border-2 border-accent"
          style={{ left: `${px}%`, top: `${py}%` }}
          initial={{ scale: 1, opacity: 0.8 }}
          animate={{ scale: 1.8, opacity: 0 }}
          transition={{ duration: 0.6, ease: EASE }}
        />
      )}
      <motion.span
        key={`t${t}`}
        className="absolute -ml-7 -mt-7 grid size-14 place-items-center rounded-full border-2 border-accent bg-accent/20"
        style={{ left: `${x}%`, top: `${y}%` }}
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      >
        <span className="size-2 rounded-full bg-accent" />
      </motion.span>
    </div>
  )
}

const NUMS = ['4829', '73015', '561829', '9043716']

function NumbersDemo() {
  const t = useTick(450)
  const lvl = Math.floor(t / 9) % NUMS.length
  const s = t % 9
  const num = NUMS[lvl]
  const phase = s < 4 ? 'show' : s < 8 ? 'type' : 'ok'
  const typed = phase === 'type' ? num.slice(0, Math.ceil(((s - 3) / 4) * num.length)) : num
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <span className="text-sm text-muted">Level {lvl + 1}</span>
      <Swap k={`${lvl}${phase === 'show'}`}>
        <div className={`num text-5xl tracking-[0.15em] transition-colors duration-200 md:text-6xl ${phase === 'ok' ? 'text-accent' : ''}`}>
          {typed}
          <span className="text-muted/40">{'_'.repeat(num.length - typed.length)}</span>
        </div>
      </Swap>
      <div className="h-1.5 w-48 overflow-hidden rounded-full bg-surface-2">
        {phase === 'show' && (
          <motion.div
            key={lvl}
            className="h-full bg-accent"
            initial={{ width: '100%' }}
            animate={{ width: '0%' }}
            transition={{ duration: 1.8, ease: 'linear' }}
          />
        )}
      </div>
    </div>
  )
}

const SEQ = [0, 4, 8, 2, 6, 1]

function SequenceDemo() {
  const t = useTick(380)
  const len = 3 + (Math.floor(t / 16) % 3)
  const s = t % 16
  const lit = s % 2 === 0 && s / 2 < len ? SEQ[s / 2] : -1
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5">
      <span className="text-sm text-muted">Level {len - 2}</span>
      <div className="grid w-[min(100%,210px)] grid-cols-3 gap-3">
        {Array.from({ length: 9 }, (_, i) => (
          <span
            key={i}
            className={`aspect-square rounded-lg transition-[background-color,scale] duration-200 ease-out ${i === lit ? 'scale-[1.04] bg-accent' : 'bg-surface-2'}`}
          />
        ))}
      </div>
    </div>
  )
}

const WORD = 'brave'
const GUESSES = ['crane', 'grape', 'brave']
const LOOK = {
  correct: 'bg-accent border-accent text-accent-ink',
  present: 'border-accent text-accent',
  absent: 'bg-surface-2 border-surface-2 text-muted',
}
const grade = (g) => [...g].map((ch, i) => (WORD[i] === ch ? 'correct' : WORD.includes(ch) ? 'present' : 'absent'))

function WordDemo() {
  const t = useTick(170) % 34
  return (
    <div className="grid h-full place-items-center">
      <div className="grid gap-1.5">
        {Array.from({ length: 4 }, (_, r) => {
          const g = GUESSES[r] ?? ''
          const start = r * 8
          const shown = Math.max(0, Math.min(5, t - start))
          const revealed = g && t >= start + 6
          const res = g ? grade(g) : []
          return (
            <div key={r} className="flex gap-1.5">
              {Array.from({ length: 5 }, (_, i) => (
                <span
                  key={i}
                  style={{ transitionDelay: revealed ? `${i * 80}ms` : '0ms' }}
                  className={`num grid size-11 place-items-center rounded-md border-2 text-xl font-semibold uppercase transition-colors duration-300 md:size-12 ${
                    revealed ? LOOK[res[i]] : i < shown ? 'border-muted text-ink' : 'border-line text-transparent'
                  }`}
                >
                  {i < shown ? g[i] : ''}
                </span>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Snake runs a loop around the board; segments glide between cells.
const SW = 16
const SH = 10
const LOOP = (() => {
  const p = []
  for (let x = 2; x <= 13; x++) p.push([x, 2])
  for (let y = 3; y <= 7; y++) p.push([13, y])
  for (let x = 12; x >= 2; x--) p.push([x, 7])
  for (let y = 6; y >= 3; y--) p.push([2, y])
  return p
})()

function SnakeDemo() {
  const t = useTick(140)
  const L = LOOP.length
  const head = t % L
  const eaten = Math.floor(t / 14)
  const food = LOOP[((eaten + 1) * 14) % L]
  return (
    <div className="flex h-full flex-col">
      <Top left={`${eaten * 10} pts`} right="snake" />
      <div className="grid flex-1 place-items-center">
        <div className="line-grid relative aspect-[16/10] w-full max-w-[420px] rounded-lg border border-line">
          <span
            className="absolute rounded-full bg-danger transition-[left,top] duration-200"
            style={{ left: pct(food[0] + 0.2, SW), top: pct(food[1] + 0.2, SH), width: pct(0.6, SW), height: pct(0.6, SH) }}
          />
          {Array.from({ length: 5 }, (_, k) => {
            const [x, y] = LOOP[(head - k + L) % L]
            return (
              <span
                key={k}
                className={`absolute rounded-[3px] transition-[left,top] duration-[140ms] ease-linear ${k === 0 ? 'bg-accent' : 'bg-accent/60'}`}
                style={{ left: pct(x + 0.05, SW), top: pct(y + 0.05, SH), width: pct(0.9, SW), height: pct(0.9, SH) }}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}

const MW = 9
const MH = 6
const MINES = new Set([3, 14, 22, 30, 41, 47])
const ORIGIN = [1, 4]
const MCELLS = Array.from({ length: MW * MH }, (_, i) => {
  const x = i % MW
  const y = Math.floor(i / MW)
  let n = 0
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx
      const ny = y + dy
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < MW && ny < MH && MINES.has(ny * MW + nx)) n++
    }
  return { i, n, d: Math.hypot(x - ORIGIN[0], y - ORIGIN[1]) }
})
const MORDER = MCELLS.filter((c) => !MINES.has(c.i)).sort((a, b) => a.d - b.d).map((c) => c.i)
const MRANK = Object.fromEntries(MORDER.map((i, r) => [i, r]))
const MFLAGS = [...MINES]

function MinesDemo() {
  const t = useTick(130) % 34
  const open = t * 3
  const flags = Math.max(0, t - 17)
  return (
    <div className="grid h-full place-items-center">
      <div className="grid w-full max-w-[400px] grid-cols-9 gap-1">
        {MCELLS.map((c) => {
          const isOpen = !MINES.has(c.i) && MRANK[c.i] < open
          const flagged = MFLAGS.indexOf(c.i) > -1 && MFLAGS.indexOf(c.i) < flags
          return (
            <span
              key={c.i}
              className={`num grid aspect-square place-items-center rounded-md text-sm font-semibold transition-colors duration-200 ${isOpen ? 'bg-surface-2' : 'bg-line'}`}
            >
              <AnimatePresence>
                {isOpen && c.n > 0 && (
                  <motion.span key="n" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className={c.n > 1 ? 'text-danger' : 'text-accent'}>
                    {c.n}
                  </motion.span>
                )}
                {flagged && (
                  <motion.span key="f" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }}>
                    <FlagIcon size={14} weight="fill" className="text-accent" />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          )
        })}
      </div>
    </div>
  )
}

const CHIMP = [[18, 30], [62, 22], [40, 62], [80, 58], [24, 78]]

function ChimpDemo() {
  const t = useTick(380) % 14
  const hidden = t >= 5
  const tapped = Math.max(0, t - 5)
  return (
    <div className="relative h-full overflow-hidden rounded-lg border border-line">
      <AnimatePresence>
        {CHIMP.map(([x, y], i) =>
          i < tapped ? null : (
            <motion.span
              key={i}
              className={`num absolute -ml-6 -mt-6 grid size-12 place-items-center rounded-lg border-2 border-accent text-xl font-semibold transition-colors duration-200 ${hidden ? 'bg-accent text-transparent' : 'bg-surface text-ink'}`}
              style={{ left: `${x}%`, top: `${y}%` }}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.25, ease: EASE }}
            >
              {i + 1}
            </motion.span>
          ),
        )}
      </AnimatePresence>
    </div>
  )
}

const SYMS = [HeartIcon, StarIcon, MoonIcon, SunIcon, LeafIcon, LightningIcon]
const DECK = [0, 3, 1, 5, 2, 4, 3, 0, 5, 1, 4, 2]
const STEPS = [[0, 3], [0, 7], [2, 5], [2, 9], [1, 6], [4, 11], [3, 8], [5, 10]]

function PairsDemo() {
  const t = useTick(420) % (STEPS.length * 3 + 5)
  const step = Math.floor(t / 3)
  const sub = t % 3
  const up = new Set()
  STEPS.forEach(([a, b], s) => {
    const match = DECK[a] === DECK[b]
    if (s < step && match) up.add(a).add(b)
    if (s === step) {
      up.add(a)
      if (sub >= 1) up.add(b)
      if (sub === 2 && !match) {
        up.delete(a)
        up.delete(b)
      }
    }
  })
  return (
    <div className="grid h-full place-items-center">
      <div className="grid w-full max-w-[340px] grid-cols-4 gap-2.5">
        {DECK.map((s, i) => {
          const Icon = SYMS[s]
          const on = up.has(i)
          return (
            <span key={i} className="aspect-square [perspective:600px]">
              <span
                className="relative block size-full transition-transform duration-300 [transform-style:preserve-3d]"
                style={{ transform: on ? 'rotateY(180deg)' : 'none' }}
              >
                <span className="absolute inset-0 rounded-lg border border-line bg-surface-2 [backface-visibility:hidden]" />
                <span className="absolute inset-0 grid place-items-center rounded-lg border border-accent/50 bg-accent/10 text-accent [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <Icon size={22} weight="duotone" />
                </span>
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

// 2048: scripted moves. Tiles keep ids so they slide; "gone" tiles slide into their merge partner and fade.
const MOVES = [
  [{ id: 1, v: 2, r: 0, c: 0 }, { id: 2, v: 2, r: 0, c: 2 }, { id: 3, v: 4, r: 2, c: 1 }, { id: 4, v: 8, r: 3, c: 3 }],
  [{ id: 1, v: 4, r: 0, c: 0 }, { id: 2, v: 2, r: 0, c: 0, gone: 1 }, { id: 3, v: 4, r: 2, c: 0 }, { id: 4, v: 8, r: 3, c: 0 }, { id: 5, v: 2, r: 1, c: 3 }],
  [{ id: 1, v: 4, r: 2, c: 0, gone: 1 }, { id: 3, v: 8, r: 2, c: 0 }, { id: 4, v: 8, r: 3, c: 0 }, { id: 5, v: 2, r: 3, c: 3 }, { id: 6, v: 2, r: 0, c: 1 }],
  [{ id: 3, v: 8, r: 3, c: 0, gone: 1 }, { id: 4, v: 16, r: 3, c: 0 }, { id: 5, v: 2, r: 3, c: 3 }, { id: 6, v: 2, r: 3, c: 1 }, { id: 7, v: 4, r: 0, c: 2 }],
]

function tile(v) {
  const p = Math.min(100, Math.log2(v) * 9)
  return { background: `color-mix(in oklab, var(--accent) ${p}%, var(--surface-2))`, color: p > 55 ? 'var(--accent-ink)' : 'var(--text)' }
}

function G2048Demo() {
  const t = useTick(900) % (MOVES.length + 1)
  const state = MOVES[Math.min(t, MOVES.length - 1)]
  return (
    <div className="grid h-full place-items-center">
      <div className="relative aspect-square w-[min(100%,250px)] rounded-xl border border-line bg-surface p-2">
        <div className="grid size-full grid-cols-4 grid-rows-4 gap-2">
          {Array.from({ length: 16 }, (_, i) => (
            <span key={i} className="rounded-md bg-surface-2/60" />
          ))}
        </div>
        <div className="absolute inset-2">
          <AnimatePresence>
            {state.map((s) => (
              <motion.span
                key={s.id}
                className="num absolute grid place-items-center rounded-md text-xl font-semibold"
                style={{ ...tile(s.v), width: 'calc(25% - 6px)', height: 'calc(25% - 6px)', zIndex: s.gone ? 0 : 1 }}
                initial={{ opacity: 0, scale: 0.4, left: `calc(${s.c * 25}% + ${s.c * 2}px)`, top: `calc(${s.r * 25}% + ${s.r * 2}px)` }}
                animate={{ opacity: s.gone ? 0 : 1, scale: 1, left: `calc(${s.c * 25}% + ${s.c * 2}px)`, top: `calc(${s.r * 25}% + ${s.r * 2}px)` }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.15, ease: 'easeOut', opacity: { duration: 0.2, delay: s.gone ? 0.1 : 0.05 } }}
              >
                {s.v}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

// Casino: three reels scroll and stop left to right; every other spin lands a win.
const REEL = [CherriesIcon, BellIcon, DiamondIcon, NumberSevenIcon, CloverIcon]
const LANDS = [[3, 3, 3], [0, 2, 1], [1, 1, 1], [4, 0, 2]]
const RH = 64

function CasinoDemo() {
  const t = useTick(110) % 30
  const spin = Math.floor(useTick(3300) % LANDS.length)
  const land = LANDS[spin]
  const win = land[0] === land[1] && land[1] === land[2]
  const stopped = (r) => t >= 8 + r * 5
  const allStopped = stopped(2)
  return (
    <div className="flex h-full flex-col">
      <Top left={`${200 + spin * 15} credits`} right="slots" />
      <div className="grid flex-1 place-items-center">
        <div className="relative grid w-full max-w-[320px] grid-cols-3 gap-3 rounded-xl border border-line p-3">
          {[0, 1, 2].map((r) => {
            const idx = stopped(r) ? land[r] : (t + r * 2) % REEL.length
            const Icon = REEL[idx]
            return (
              <div key={r} className="relative grid place-items-center overflow-hidden rounded-lg bg-surface-2/60" style={{ height: RH * 1.6 }}>
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={`${idx}-${stopped(r)}-${stopped(r) ? spin : t}`}
                    initial={{ y: -RH, opacity: 0.4 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: RH, opacity: 0.4 }}
                    transition={stopped(r) ? { type: 'spring', stiffness: 380, damping: 22 } : { duration: 0.1, ease: 'linear' }}
                  >
                    <Icon size={38} weight="duotone" className={idx === 0 || idx === 3 ? 'text-danger' : 'text-accent'} />
                  </motion.span>
                </AnimatePresence>
              </div>
            )
          })}
          <div
            className={`pointer-events-none absolute inset-1 rounded-lg border-2 transition-colors duration-300 ${allStopped && win ? 'border-accent' : 'border-transparent'}`}
          />
        </div>
      </div>
    </div>
  )
}

// Chess: a four-move checkmate (queen and bishop on f7), then the loop restarts.
const CH_START = 'rnbqkbnrpppppppp' + ' '.repeat(32) + 'PPPPPPPPRNBQKBNR'
const CH_TYPE = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 }
const CH_MOVES = [[52, 36], [12, 28], [61, 34], [1, 18], [59, 31], [6, 21], [31, 13]]

function ChessDemo() {
  const tick = useTick(750)
  const t = tick % 12
  const done = Math.min(t, CH_MOVES.length)
  const at = [...CH_START].map((ch, sq) => (ch === ' ' ? null : { id: sq, ch }))
  for (const [from, to] of CH_MOVES.slice(0, done)) {
    at[to] = at[from]
    at[from] = null
  }
  const last = done ? CH_MOVES[done - 1] : []
  const mate = done === CH_MOVES.length
  return (
    <div className="flex h-full flex-col">
      <Top left={mate ? 'checkmate' : `move ${Math.floor(done / 2) + 1}`} right="chess" />
      <div className="grid flex-1 place-items-center">
        <Swap k={Math.floor(tick / 12)}>
          <div className="relative grid w-[208px] grid-cols-8 overflow-hidden rounded-lg border border-line md:w-[232px]">
            {at.map((_, i) => (
              <span
                key={i}
                className={`aspect-square transition-colors duration-300 ${
                  last.includes(i) ? 'bg-accent/50' : ((i >> 3) + (i & 7)) % 2 ? SQ_DARK : SQ_LIGHT
                }`}
              />
            ))}
            {at.map(
              (pc, sq) =>
                pc && (
                  <span
                    key={pc.id}
                    className="absolute left-0 top-0 h-[12.5%] w-[12.5%] transition-[translate] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                    style={{ translate: `${(sq & 7) * 100}% ${(sq >> 3) * 100}%` }}
                  >
                    <ChessPiece type={CH_TYPE[pc.ch.toLowerCase()]} color={pc.ch === pc.ch.toLowerCase() ? 1 : 0} className="size-full" />
                  </span>
                ),
            )}
          </div>
        </Swap>
      </div>
    </div>
  )
}

// Blackjack: 16 against a king, hit a five for 21, dealer flips to 18.
const BJ_YOU = [{ id: 's10', s: 's', r: 10 }, { id: 'h6', s: 'h', r: 6 }, { id: 'd5', s: 'd', r: 5 }]
const BJ_DEALER = [{ id: 'c13', s: 'c', r: 13 }, { id: 'h8', s: 'h', r: 8 }]

function BlackjackDemo() {
  const tick = useTick(450)
  const t = tick % 14
  const hit = t >= 4
  const open = t >= 7
  const won = t >= 9
  const rows = [
    { label: 'Dealer', total: open ? 18 : 10, cards: BJ_DEALER, up: (i) => i === 0 || open },
    { label: 'You', total: hit ? 21 : 16, cards: BJ_YOU.slice(0, hit ? 3 : 2), up: () => true },
  ]
  return (
    <div className="flex h-full flex-col">
      <Top left={`${won ? 210 : 200} credits`} right="blackjack" />
      <div className="grid flex-1 place-items-center">
        <Swap k={Math.floor(tick / 14)}>
          <div className="grid gap-3 sm:gap-4">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center gap-4">
                <div className="w-14">
                  <div className="text-xs text-muted">{row.label}</div>
                  <div className={`num text-2xl transition-colors duration-300 ${won && row.label === 'You' ? 'text-accent' : 'text-ink'}`}>{row.total}</div>
                </div>
                <div className="flex w-[208px] gap-2">
                  {row.cards.map((c, i) => (
                    <motion.div key={c.id} initial={i > 1 ? { opacity: 0, x: 20, y: -14 } : false} animate={{ opacity: 1, x: 0, y: 0 }} transition={{ duration: 0.3, ease: EASE }}>
                      <PlayingCard card={c} up={row.up(i)} />
                    </motion.div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Swap>
      </div>
    </div>
  )
}

// Claude run: a small autopilot of the real game (same sprites and jump physics); jumps when a cactus gets close.
const PREVIEW_SPEED = 300
const VIEW = 380 // narrower slice of the world than the game, so sprites read bigger in the card

// view = world width shown (H tall). Cover = tile background: fills its box, no score. Runs only while on screen.
function RunLive({ view = VIEW, cover = false }) {
  const ref = useRef(null)
  const reduce = useReducedMotion()
  // Cover: the world shifts right, so Claude runs clear of the tile's faded left edge. Visible x = [-lead, view - lead].
  const lead = cover ? Math.round(view * 0.38) : 0

  useEffect(() => {
    const c = ref.current
    const ctx = c.getContext('2d')
    const cactus = (x) => {
      const size = CACTI[Math.random() < 0.6 ? 0 : 1]
      const count = Math.random() < 0.7 ? 1 : 2
      return { x, y: GROUND - size.h, w: size.w * count + (count - 1) * 4, h: size.h, unit: size.w, count }
    }
    const g = {
      t: 0,
      dist: 0,
      y: 0,
      vy: 0,
      obs: [cactus(300 + lead * 0.5)],
      next: 300,
      clouds: Array.from({ length: Math.ceil(view / 125) }, (_, i) => ({ x: 70 - lead + i * 135 + Math.random() * 30, y: [34, 22, 46][i % 3] })),
      bumps: Array.from({ length: Math.ceil(view / 46) + 1 }, (_, i) => ({ x: i * 46 - lead + Math.random() * 30, w: 2 + Math.random() * 4 })),
    }
    let k
    const read = () => {
      k = { ink: cssVar('--text'), muted: cssVar('--muted'), line: cssVar('--line'), font: cssVar('--font-mono') || 'monospace' }
    }
    read()

    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const cw = c.clientWidth
      const w = Math.round(cw * dpr)
      const h = Math.round(cw * (H / view) * dpr)
      if (c.width !== w || c.height !== h) {
        c.width = w
        c.height = h
      }
      const s = (cw / view) * dpr
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.setTransform(s, 0, 0, s, lead * s, 0)
      ctx.fillStyle = k.line
      g.clouds.forEach((cl) => {
        ctx.fillRect(cl.x, cl.y, 34, 6)
        ctx.fillRect(cl.x + 6, cl.y - 5, 18, 5)
      })
      ctx.fillStyle = k.muted
      ctx.fillRect(-lead, GROUND, view, 1.5)
      g.bumps.forEach((b) => ctx.fillRect(b.x, GROUND + 5, b.w, 1.5))
      ctx.fillStyle = k.ink
      g.obs.forEach((o) => drawCactus(ctx, o))
      ctx.fillStyle = CLAUDE_ORANGE
      const rows = g.y > 0 ? STAND : RUN[Math.floor(g.t * 10) % 2]
      drawSprite(ctx, rows, DINO_X, GROUND - STAND_H - g.y, CPX)
      if (cover) return
      ctx.fillStyle = k.muted
      ctx.font = `600 13px ${k.font}`
      ctx.textAlign = 'right'
      ctx.fillText(String(Math.floor(g.dist * 0.025)).padStart(5, '0'), view - 10, 20)
    }

    draw()
    // A paused or still view has no loop to pick up a theme change.
    const mo = new MutationObserver(() => {
      read()
      draw()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    if (reduce) return () => mo.disconnect()

    let id = 0
    let last = 0
    let n = 0
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000))
      last = now
      if (++n % 30 === 0) read()
      const dx = PREVIEW_SPEED * dt
      g.t += dt
      g.dist += dx
      g.obs.forEach((o) => (o.x -= dx))
      g.obs = g.obs.filter((o) => o.x + o.w > -lead - 10)
      g.next -= dx
      if (g.next <= 0) {
        g.obs.push(cactus(view - lead + 20))
        g.next = 220 + Math.random() * 160
      }
      g.clouds.forEach((cl) => {
        cl.x -= dx * 0.2
        if (cl.x < -lead - 40) cl.x = view - lead + Math.random() * 60
      })
      g.bumps.forEach((b) => {
        b.x -= dx
        if (b.x < -lead - 8) b.x += view + 40
      })
      // Autopilot: hop when the next cactus is about to reach Claude.
      const o = g.obs.find((x) => x.x + x.w > DINO_X)
      if (o && g.y === 0 && g.vy === 0 && o.x - (DINO_X + STAND_W) < 34) {
        g.vy = JUMP
        g.y = 0.01
      }
      if (g.y > 0) {
        g.vy += GRAVITY * dt
        g.y = Math.max(0, g.y - g.vy * dt)
        if (g.y === 0) g.vy = 0
      }
      draw()
      id = requestAnimationFrame(loop)
    }
    const play = (on) => {
      if (on && !id) {
        last = performance.now()
        id = requestAnimationFrame(loop)
      } else if (!on && id) {
        cancelAnimationFrame(id)
        id = 0
      }
    }
    const io = new IntersectionObserver(([e]) => play(e.isIntersecting))
    io.observe(c)
    return () => {
      io.disconnect()
      mo.disconnect()
      play(false)
    }
  }, [reduce, view, cover, lead])

  if (cover) return <canvas ref={ref} className="absolute inset-0 size-full" />
  return <canvas ref={ref} className="block w-full rounded-lg" style={{ aspectRatio: `${view} / ${H}` }} />
}

function DinoDemo() {
  return (
    <div className="grid h-full place-items-center">
      <RunLive />
    </div>
  )
}

// Bug hunt: the real game on autopilot (same rules and 3D view), in a wider, shorter frame. The bot never dies;
// the run restarts after wave 3 so the room never overfills.
const HUNT_W = 320
const HUNT_H = 160

// The real game on autopilot (hero demo, home tile cover). Runs only while on screen; still frame under reduced motion.
function HuntLive({ vw, vh, cover = false }) {
  const scene = useRef(null)
  const hud = useRef(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const view = createView(scene.current, hud.current, { vw, vh, wide: cover })
    let g = newGame('survival')
    let k = palette()
    const sim = (dt) => {
      step(g, bot(g), dt)
      g.hp = MAX_HP
      if (g.wave > 3) g = newGame('survival')
    }
    // The game's Camera setting (default off = no bob / lean / kick / shake) holds here too.
    const cam = getValue('bughuntCam', false) === true ? 1 : 0
    const draw = () => view.draw(g, k, { fx: !reduce, cam })
    // Start a few seconds into the first wave, so bugs are already in view.
    for (let i = 0; i < 300; i++) sim(1 / 60)
    draw()
    // A paused or still view has no loop to pick up a theme change.
    const mo = new MutationObserver(() => {
      k = palette()
      draw()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    if (reduce) {
      return () => {
        mo.disconnect()
        view.dispose()
      }
    }

    let id = 0
    let last = 0
    let n = 0
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000))
      last = now
      if (++n % 30 === 0) k = palette()
      sim(dt)
      draw()
      id = requestAnimationFrame(loop)
    }
    const play = (on) => {
      if (on && !id) {
        last = performance.now()
        id = requestAnimationFrame(loop)
      } else if (!on && id) {
        cancelAnimationFrame(id)
        id = 0
      }
    }
    const io = new IntersectionObserver(([e]) => play(e.isIntersecting))
    io.observe(scene.current)
    return () => {
      io.disconnect()
      mo.disconnect()
      play(false)
      view.dispose()
    }
  }, [reduce, vw, vh, cover])

  // Cover: both layers fill the box and crop alike (object-cover), so the crosshair stays centred.
  if (cover) {
    return (
      <>
        <canvas ref={scene} className="absolute inset-0 size-full object-cover" />
        <canvas ref={hud} className="absolute inset-0 size-full object-cover" />
      </>
    )
  }
  return (
    <div className="relative w-full overflow-hidden rounded-lg">
      <canvas ref={scene} className="block w-full" style={{ aspectRatio: `${vw} / ${vh}` }} />
      <canvas ref={hud} className="pointer-events-none absolute inset-0 size-full" />
    </div>
  )
}

function BugHuntDemo() {
  return (
    <div className="grid h-full place-items-center">
      <HuntLive vw={HUNT_W} vh={HUNT_H} />
    </div>
  )
}

// Jumper: the real game on autopilot (plan = search ahead for a path that survives), starting 300 tiles in so
// wide gaps, double jumps and slide bars show up soon. A crash restarts it. Runs only while on screen; still frame
// under reduced motion.
const PULSE_VIEW = 16 // tiles shown (the game shows 20): bigger in the card

// w = tiles shown. Cover = tile background: fills its box, player clear of the faded left edge, no distance.
function PulseLive({ w = PULSE_VIEW, cover = false }) {
  const ref = useRef(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const c = ref.current
    let g
    let k = pulsePalette()
    let path = []
    let at = 0
    let move = [false, false] // [jump held, ↓ held]
    let n = 0 // sub-steps run
    let acc = 0
    // Advance one sub-step; a fresh plan every 12 ticks (or when the last one runs out). A plan that finds nothing
    // keeps the rest of the old one (still a safe path; dropping it crashed ≈1 run in 20).
    const sim = () => {
      if (n % TICK === 0) {
        extend(g)
        if (at >= 12 || at >= path.length) {
          const p = plan(g, 45)
          if (p) {
            path = p
            at = 0
          }
        }
        move = path[at++] ?? [false, false]
      }
      substep(g, move[0], move[1])
      n++
    }
    const fresh = () => {
      g = newRun(Math.random, 30 + BIOME_LEN * (2 + Math.floor(Math.random() * 4))) // a random biome, 30 m in (≥ 330 m: real gaps)
      path = []
      at = 0
      n = 0
      // Start a couple of seconds in, so the view already has gaps and ledges in it.
      for (let i = 0; i < 240 * 2.2 && !g.dead; i++) {
        sim()
        if (i % 4 === 0) follow(g, 4 / 240)
      }
      extend(g)
    }
    fresh()
    const draw = () => renderPulse(c, g, k, { fx: !reduce, w, ...(cover ? { cam: w * 0.42, hud: false } : {}) })
    draw()
    const mo = new MutationObserver(() => {
      k = pulsePalette()
      draw()
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    if (reduce) return () => mo.disconnect()

    let id = 0
    let last = 0
    let f = 0
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000))
      last = now
      if (++f % 30 === 0) k = pulsePalette()
      if (g.dead) {
        g.dead += dt
        if (g.dead > 1) fresh()
      } else {
        acc += dt
        while (acc >= STEP && !g.dead) {
          acc -= STEP
          sim()
        }
        follow(g, dt)
        extend(g)
        prune(g)
      }
      draw()
      id = requestAnimationFrame(loop)
    }
    const play = (on) => {
      if (on && !id) {
        last = performance.now()
        id = requestAnimationFrame(loop)
      } else if (!on && id) {
        cancelAnimationFrame(id)
        id = 0
      }
    }
    const io = new IntersectionObserver(([e]) => play(e.isIntersecting))
    io.observe(c)
    return () => {
      io.disconnect()
      mo.disconnect()
      play(false)
    }
  }, [reduce, w, cover])

  if (cover) return <canvas ref={ref} className="absolute inset-0 size-full" />
  return <canvas ref={ref} className="block w-full rounded-lg" style={{ aspectRatio: `${w} / ${PULSE_H}` }} />
}

function PulseDemo() {
  return (
    <div className="grid h-full place-items-center">
      <PulseLive />
    </div>
  )
}

// Surfer / Parkour: a scripted camera through a real generated world: riding each ramp's side and flying to the
// next (surf), or running over block tops and hopping between them (parkour). Decorative; runs only while on screen;
// a still frame under reduced motion.
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
const SURF_V = 1400 // camera speed along x (units / s)
const KZ_V = 270

// Surf: eye on a ramp's side, `d` below its ridge, `u` along it (side ±1 = left / right of its heading). The path:
// ride a ramp from u 300 to its end − 150, then fly a curve (leaving along this ramp's heading) to the next one.
const ridePoint = (r, u, side, d = 170) => {
  const c = Math.cos(r.head)
  const sn = Math.sin(r.head)
  const off = (side * d) / Math.tan(r.a)
  return [r.x + c * u - sn * off, r.y + sn * u + c * off, r.z - r.drop * u - d + 70]
}
const surfRamps = (g) => g.brushes.filter((b) => b.kind === 'ramp').sort((a, b) => a.id - b.id)
// The side facing the next ramp.
const sideOf = (r, n) => (n ? Math.sign(-Math.sin(r.head) * (n.x - r.x) + Math.cos(r.head) * (n.y - r.y)) || 1 : 1)
function surfLeg(g, id) {
  const rs = surfRamps(g)
  const i = rs.findIndex((b) => b.id === id)
  const r = rs[i]
  const n = rs[i + 1]
  if (!r || !n) return null
  const p0 = ridePoint(r, r.len - 150, sideOf(r, n))
  const p1 = ridePoint(n, 300, sideOf(n, rs[i + 2]))
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1])
  const c = [p0[0] + Math.cos(r.head) * len * 0.5, p0[1] + Math.sin(r.head) * len * 0.5]
  return { r, n, p0, p1, c, len }
}
// st = { id (ramp), u (riding) | f (0..1 flying to the next) }.
function surfAt(g, st) {
  const L = surfLeg(g, st.id)
  if (!L) return null
  if (st.f == null) return ridePoint(L.r, st.u, sideOf(L.r, L.n))
  const u = st.f
  const q = (a, b, c) => (1 - u) * (1 - u) * a + 2 * u * (1 - u) * b + u * u * c
  return [q(L.p0[0], L.c[0], L.p1[0]), q(L.p0[1], L.c[1], L.p1[1]), L.p0[2] + (L.p1[2] - L.p0[2]) * u + 0.1 * L.len * 4 * u * (1 - u)]
}
function surfMove(g, st, ds) {
  let { id, u, f } = st
  for (let k = 0; k < 4 && ds > 0; k++) {
    const L = surfLeg(g, id)
    if (!L) break
    if (f == null) {
      const end = L.r.len - 150
      if (u + ds < end) return { id, u: u + ds, f: null }
      ds -= end - u
      f = 0
    }
    if (f + ds / L.len < 1) return { id, f: f + ds / L.len }
    ds -= (1 - f) * L.len
    id = L.n.id
    u = 300
    f = null
  }
  return { id, u: u ?? 300, f }
}

// Parkour: run across each block toward the next one, then hop (bhop rows: hop from the middle, no run).
const centerOf = (b) => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2]
function kzLegs(g, id, from) {
  const b = g.brushes.find((q) => q.id === id)
  const n = g.brushes.find((q) => q.id === id + 1)
  if (!b || !n) return []
  const c = centerOf(b)
  const cn = centerOf(n)
  const len = Math.hypot(cn[0] - c[0], cn[1] - c[1]) || 1
  const d = [(cn[0] - c[0]) / len, (cn[1] - c[1]) / len]
  const sup = (q) => (Math.abs(d[0]) * (q.max[0] - q.min[0])) / 2 + (Math.abs(d[1]) * (q.max[1] - q.min[1])) / 2
  const out = b.kind === 'bhop' ? c : [c[0] + d[0] * (sup(b) - 14), c[1] + d[1] * (sup(b) - 14)]
  const land = n.kind === 'bhop' ? cn : [cn[0] - d[0] * (sup(n) - 26), cn[1] - d[1] * (sup(n) - 26)]
  const X = [out[0], out[1], b.max[2] + 64]
  const E = [land[0], land[1], n.max[2] + 64]
  const run = Math.hypot(X[0] - from[0], X[1] - from[1])
  const fly = Math.hypot(E[0] - X[0], E[1] - X[1])
  return [
    { a: from, b: X, dur: run / KZ_V, arc: 0 },
    { a: X, b: E, dur: Math.max(0.55, fly / KZ_V), arc: 50 + Math.max(0, n.max[2] - b.max[2]) * 0.7, next: id + 1 },
  ]
}

// cover = fills its box (a home tile's window); the view takes any shape, so no remount on resize.
function StrafeLive({ mode, cover }) {
  const ref = useRef(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    const c = ref.current
    const view = createStrafeGL(c)
    if (!view) return
    const accent = (() => {
      const s = cssVar('--accent').replace('#', '')
      const n = parseInt(s.length === 3 ? [...s].map((ch) => ch + ch).join('') : s, 16)
      return Number.isNaN(n) ? [200, 240, 90] : [n >> 16, (n >> 8) & 255, n & 255]
    })()
    const g = strafeRun(mode)
    g.cp = null // the demo keeps nothing behind it
    let eye
    let yaw = 0
    let pitch = -0.12
    // Surf: a path state along the ramps. Parkour: legs (run, hop) from block to block.
    let st = null
    let clock = 0
    let legs = []
    let leg = 0
    let t = 0
    const first = g.brushes.find((q) => q.id === 0)
    let pos = first ? [...centerOf(first), first.max[2] + 64] : [0, 0, 100]
    const move = (dt) => {
      clock += dt
      if (mode === 'surf') {
        st = surfMove(g, st, SURF_V * dt)
        const e = surfAt(g, st)
        const ahead = surfAt(g, surfMove(g, st, 80))
        if (!e || !ahead) return
        eye = e
        const want = Math.atan2(ahead[1] - e[1], ahead[0] - e[0])
        yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, dt * 4)
        pitch = -0.1 + Math.atan2(ahead[2] - e[2], 80) * 0.5
      } else {
        if (!legs.length || leg >= legs.length) {
          const id = legs.length ? legs[legs.length - 1].next : 0
          legs = kzLegs(g, id, pos)
          leg = 0
          t = 0
          if (!legs.length) return
        }
        const L = legs[leg]
        t += dt
        const u = L.dur > 0 ? Math.min(1, t / L.dur) : 1
        eye = lerp3(L.a, L.b, u)
        eye[2] += L.arc * 4 * u * (1 - u)
        const want = Math.atan2(L.b[1] - L.a[1], L.b[0] - L.a[0])
        if (Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) > 4) yaw += (Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw))) * Math.min(1, dt * 6)
        if (u >= 1) {
          pos = L.b
          leg++
          t = 0
        }
      }
      g.p.pos = [eye[0], eye[1], eye[2] - S_EYE]
      strafeExtend(g)
    }
    if (mode === 'surf') st = { id: surfRamps(g)[0].id, u: 300, f: null }
    // Start a moment in (the view already moving along a ramp / between blocks).
    for (let i = 0; i < 60; i++) move(1 / 60)
    const draw = () => view.render(g, { accent, cam: { eye, yaw, pitch }, t: clock, still: reduce })
    draw()
    let id = 0
    // A resize while still (off screen, reduced motion) redraws at the new size.
    const ro = new ResizeObserver(() => {
      if (!id) draw()
    })
    ro.observe(c)
    if (reduce) {
      return () => {
        ro.disconnect()
        view.dispose()
      }
    }
    let last = 0
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      move(dt)
      draw()
      id = requestAnimationFrame(loop)
    }
    const play = (on) => {
      if (on && !id) {
        last = performance.now()
        id = requestAnimationFrame(loop)
      } else if (!on && id) {
        cancelAnimationFrame(id)
        id = 0
      }
    }
    const io = new IntersectionObserver(([e]) => play(e.isIntersecting))
    io.observe(c)
    return () => {
      io.disconnect()
      ro.disconnect()
      play(false)
      view.dispose()
    }
  }, [mode, reduce])
  if (cover) return <canvas ref={ref} className="absolute inset-0 size-full" />
  return <canvas ref={ref} className="block w-full rounded-lg" style={{ aspectRatio: '16 / 10' }} />
}

function SurferDemo() {
  return (
    <div className="grid h-full place-items-center">
      <StrafeLive mode="surf" />
    </div>
  )
}

function ParkourDemo() {
  return (
    <div className="grid h-full place-items-center">
      <StrafeLive mode="kz" />
    </div>
  )
}

// Live covers behind a home tile (id → component). Wide view: the tile window is about 3:1.
// A cover takes its window's own shape (w / h, no crop); a clearly new shape remounts it with a fresh canvas.
function CoverFrame({ children }) {
  const box = useRef(null)
  const [ratio, setRatio] = useState(0)
  useEffect(() => {
    const el = box.current
    const ro = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return
      const next = Math.round((el.clientWidth / el.clientHeight) * 10) / 10
      setRatio((r) => (Math.abs(r - next) > 0.15 ? next : r))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className="absolute inset-0">
      {ratio > 0 && children(ratio)}
    </div>
  )
}

function BugHuntCover() {
  return <CoverFrame>{(r) => <HuntLive key={r} vw={Math.round(160 * r)} vh={160} cover />}</CoverFrame>
}

function DinoCover() {
  return <CoverFrame>{(r) => <RunLive key={r} view={Math.round(H * r)} cover />}</CoverFrame>
}

function PulseCover() {
  return <CoverFrame>{(r) => <PulseLive key={r} w={PULSE_H * r} cover />}</CoverFrame>
}

const SurferCover = () => <StrafeLive mode="surf" cover />
const ParkourCover = () => <StrafeLive mode="kz" cover />

export const COVERS = {
  bughunt: BugHuntCover,
  dino: DinoCover,
  pulse: PulseCover,
  surfer: SurferCover,
  parkour: ParkourCover,
}

export const DEMOS = {
  typing: TypingDemo,
  math: MathDemo,
  reaction: ReactionDemo,
  aim: AimDemo,
  pulse: PulseDemo,
  surfer: SurferDemo,
  parkour: ParkourDemo,
  numbers: NumbersDemo,
  sequence: SequenceDemo,
  word: WordDemo,
  snake: SnakeDemo,
  mines: MinesDemo,
  chimp: ChimpDemo,
  pairs: PairsDemo,
  2048: G2048Demo,
  chess: ChessDemo,
  blackjack: BlackjackDemo,
  slots: CasinoDemo,
  bughunt: BugHuntDemo,
  dino: DinoDemo,
}
