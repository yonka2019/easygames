import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CornersInIcon, CornersOutIcon } from '@phosphor-icons/react'
import { useGame } from '../components/GameFrame'
import { Button, EASE, IconSwap, IconToggle, Kbd, Swap } from '../components/ui'
import { clearValue, getValue, setValue } from '../lib/store'
import { cssVar } from '../lib/util'
import { meters, newRun, resumeAt, seeded, speedOf, step } from './strafeLogic'
import { createStrafeGL } from './strafeGL'
import { fullWidth, shellClass, useFullScreen } from './useFullScreen'

// Surfer + Parkour: first-person movement like the classic surf / KZ mods (rules in strafeLogic, 3D in strafeGL).
// Endless generated worlds, no saved records (the player asked for none). Surfer: a fall ends the run. Parkour:
// infinite; stage pads are the checkpoints (arrows on them point the way), a fall sends you back to the last one. The
// checkpoint is saved ({ seed, pad, stage }: the same seed rebuilds the same course), so Play continues there later.
// The world lives in a ref, stepped by a rAF loop; speed / distance are written to the DOM directly each frame.
const VW = 16
const VH = 10
const SENS = 0.0022 // rad per mouse pixel
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const byMouse = (e) => !!e && e.detail > 0 && !['touch', 'pen'].includes(e.nativeEvent?.pointerType)
const FULL_W = fullWidth(VW / VH)
const hex = (h) => {
  const s = h.replace('#', '')
  const f = s.length === 3 ? [...s].map((c) => c + c).join('') : s
  const n = parseInt(f, 16)
  return Number.isNaN(n) ? [200, 240, 90] : [n >> 16, (n >> 8) & 255, n & 255]
}
const TEXT = {
  surf: { tip: 'Hold A or D into the ramp. Don\'t hold W.', fell: 'You fell' },
  kz: { tip: 'Jump block to block. Pads are checkpoints.' },
}

// Parkour's saved checkpoint, or null (none, or not a usable one).
const loadCp = () => {
  const v = getValue('parkour', null)
  return v && Number.isInteger(v.seed) && Number.isInteger(v.pad) && v.stage > 0 ? v : null
}
// A fresh world (Parkour: on its own seed, kept for the save), or the saved checkpoint's course with you on its pad.
function makeRun(mode, cp) {
  if (mode !== 'kz') return newRun(mode)
  if (cp) {
    const g = newRun('kz', seeded(cp.seed))
    g.seed = cp.seed
    if (resumeAt(g, cp.pad)) return g
  }
  const seed = (Math.random() * 2 ** 31) | 0
  const g = newRun('kz', seeded(seed))
  g.seed = seed
  return g
}

function StrafeGame({ mode }) {
  const { ended } = useGame()
  const reduce = useReducedMotion()
  const box = useRef(null)
  const canvas = useRef(null)
  const view = useRef(null)
  // Parkour: the checkpoint saved last (Play continues there).
  const [saved, setSaved] = useState(() => (mode === 'kz' ? loadCp() : null))
  const savedRef = useRef(saved)
  savedRef.current = saved
  const game = useRef(null)
  if (!game.current) game.current = makeRun(mode, saved)
  const accent = useRef([200, 240, 90])
  // look = mouse turn this frame; jump = a fresh press this frame.
  const inp = useRef({ keys: new Set(), look: 0, lookY: 0, jump: false })
  const statusRef = useRef('idle')
  const [status, setStatus] = useState('idle') // idle | run | pause | over
  const [final, setFinal] = useState(null)
  const [note, setNote] = useState(null)
  const [noGL, setNoGL] = useState(false)
  const pausedAt = useRef(0)
  const speedEl = useRef(null)
  const distEl = useRef(null)
  const cpEl = useRef(null)
  const flashEl = useRef(null)
  const fx = useRef(true)
  fx.current = !reduce
  const [coarse] = useState(() => !!window.matchMedia?.('(pointer: coarse)').matches)

  const setStat = (s) => {
    statusRef.current = s
    setStatus(s)
  }

  // HUD numbers straight into the DOM (every frame; React state would re-render the bar 60 times a second).
  const hud = useCallback(() => {
    const g = game.current
    if (speedEl.current) speedEl.current.textContent = Math.round(speedOf(g))
    if (distEl.current) distEl.current.textContent = `${meters(g.far)} m`
    if (cpEl.current) cpEl.current.textContent = g.cp ? g.cp.stage : 0
    if (flashEl.current) flashEl.current.style.opacity = fx.current ? (g.flash * 0.45).toFixed(3) : '0'
  }, [])

  const draw = useCallback(() => {
    // t runs the light through the pad arrows; still = fixed shades (reduced motion).
    view.current?.render(game.current, { accent: accent.current, t: game.current.t, still: !fx.current })
    hud()
  }, [hud])

  const clearInput = () => {
    const i = inp.current
    i.keys.clear()
    i.look = 0
    i.lookY = 0
    i.jump = false
  }
  const lock = () => {
    try {
      box.current?.requestPointerLock?.()?.catch?.(() => {})
    } catch {
      // No pointer lock (old browser, denied): the arrow keys still turn.
    }
  }

  const start = useCallback((e) => {
    // The world behind the start panel is the one you play (only a used one is replaced).
    if (statusRef.current !== 'idle' || game.current.t > 0) game.current = makeRun(mode, savedRef.current)
    clearInput()
    setNote(null)
    setStat('run')
    if (byMouse(e)) lock()
  }, [mode])

  const pause = useCallback(() => {
    if (statusRef.current !== 'run') return
    clearInput()
    document.exitPointerLock?.()
    pausedAt.current = performance.now()
    setStat('pause')
  }, [])

  const resume = useCallback((e) => {
    if (statusRef.current !== 'pause') return
    setStat('run')
    if (byMouse(e)) lock()
  }, [])

  // Surfer: a fall ends the run (no record kept; the grey ring plays). Parkour never ends by itself.
  const finish = useCallback(() => {
    const g = game.current
    setFinal({ m: meters(g.far), top: Math.round(g.top) })
    ended()
    clearInput()
    document.exitPointerLock?.()
    setStat('over')
  }, [ended])

  // Parkour: forget the saved checkpoint.
  const forget = () => {
    clearValue('parkour')
    setSaved(null)
  }
  // Parkour: a fresh course (from the pause panel); the old checkpoint goes.
  const restart = useCallback(
    (e) => {
      clearValue('parkour')
      setSaved(null)
      game.current = makeRun(mode, null)
      clearInput()
      setNote(null)
      setStat('run')
      if (byMouse(e)) lock()
    },
    [mode],
  )

  const { shell, full, win, winRef, setWin, toggle: toggleFull } = useFullScreen(pause)

  // Start panel: delete the saved checkpoint, a fresh course shows behind the panel.
  const resetCp = () => {
    if (!window.confirm('Delete the saved checkpoint?')) return
    forget()
    game.current = makeRun(mode, null)
    draw()
  }

  useEffect(() => {
    accent.current = hex(cssVar('--accent'))
    const v = createStrafeGL(canvas.current)
    view.current = v
    if (!v || !v.live) {
      setNoGL(true)
      console.warn('Strafe: no WebGL here.')
    }
    draw()
    const ro = new ResizeObserver(() => draw())
    ro.observe(canvas.current)
    return () => {
      ro.disconnect()
      v?.dispose()
      view.current = null
    }
  }, [draw])

  // Main loop: runs only while playing.
  useEffect(() => {
    if (status !== 'run') return
    let id
    let last = performance.now()
    let seen = game.current.note
    let cpAt = game.current.cp?.pad
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
      last = now
      const g = game.current
      const i = inp.current
      const k = i.keys
      const on = (...codes) => (codes.some((c) => k.has(c)) ? 1 : 0)
      step(
        g,
        {
          fwd: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
          side: on('KeyD') - on('KeyA'),
          turn: on('ArrowLeft') - on('ArrowRight'),
          look: i.look,
          lookY: i.lookY,
          jump: i.jump,
        },
        dt,
      )
      i.look = 0
      i.lookY = 0
      i.jump = false
      draw()
      // Parkour: a new checkpoint is saved at once (a closed tab keeps it).
      if (g.cp && g.cp.pad !== cpAt) {
        cpAt = g.cp.pad
        if (g.cp.stage > 0) {
          const v = { seed: g.seed, pad: g.cp.pad, stage: g.cp.stage }
          setValue('parkour', v)
          setSaved(v)
        }
      }
      if (g.note !== seen) {
        seen = g.note
        if (g.note) setNote({ id: performance.now(), text: g.note.text })
      }
      if (g.over) {
        finish()
        return
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [status, draw, finish])

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), 1300)
    return () => clearTimeout(id)
  }, [note])

  // Wheel and middle click = jump (each notch a fresh press: spin it to time hops). While playing they never scroll
  // the page; over the view a middle click never starts auto-scroll.
  useEffect(() => {
    const over = (e) => box.current?.contains(e.target)
    const wheel = (e) => {
      if (statusRef.current !== 'run') return
      e.preventDefault()
      if (e.deltaY) inp.current.jump = true
    }
    const middle = (e) => {
      if (e.button !== 1) return
      const run = statusRef.current === 'run'
      if (!run && !over(e)) return
      e.preventDefault()
      if (run && e.type === 'mousedown') inp.current.jump = true
    }
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('mousedown', middle, { passive: false })
    window.addEventListener('auxclick', middle)
    return () => {
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('mousedown', middle)
      window.removeEventListener('auxclick', middle)
    }
  }, [])

  useEffect(() => {
    const down = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'KeyF') {
        if (!e.repeat && !e.target.closest?.('input, textarea, select')) {
          e.preventDefault()
          toggleFull()
        }
        return
      }
      const s = statusRef.current
      // Window mode has no browser Esc: Esc leaves it when not playing (not the Esc that just paused).
      if (e.code === 'Escape' && winRef.current && s !== 'run' && !e.repeat && performance.now() - pausedAt.current > 300) {
        e.preventDefault()
        setWin(false)
        return
      }
      const go = e.code === 'Enter' || e.code === 'NumpadEnter'
      if (s === 'run') {
        if (MOVE_KEYS.includes(e.code)) {
          e.preventDefault() // arrows and Space would scroll the page
          if (e.code === 'Space' && !e.repeat) inp.current.jump = true
          inp.current.keys.add(e.code)
        } else if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) pause()
        return
      }
      if (e.repeat || e.target.closest?.('button, input, textarea, select')) return
      if (s === 'pause' && (go || e.code === 'Space' || e.code === 'KeyP')) {
        e.preventDefault()
        resume()
      } else if ((s === 'idle' && (go || e.code === 'Space')) || (s === 'over' && go)) {
        e.preventDefault()
        start()
      }
    }
    const up = (e) => inp.current.keys.delete(e.code)
    const mouse = (e) => {
      if (document.pointerLockElement !== box.current) return
      inp.current.look -= clamp(e.movementX, -200, 200) * SENS
      inp.current.lookY -= clamp(e.movementY, -200, 200) * SENS
    }
    const unlocked = () => {
      if (!document.pointerLockElement) pause()
    }
    const hidden = () => {
      if (document.hidden) pause()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', pause)
    document.addEventListener('mousemove', mouse)
    document.addEventListener('pointerlockchange', unlocked)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', pause)
      document.removeEventListener('mousemove', mouse)
      document.removeEventListener('pointerlockchange', unlocked)
      document.removeEventListener('visibilitychange', hidden)
      if (document.pointerLockElement) document.exitPointerLock?.()
    }
  }, [mode, start, pause, resume, toggleFull, winRef, setWin])

  // A click on the view grabs the mouse (look around).
  const onPointerDown = (e) => {
    if (statusRef.current !== 'run' || e.pointerType !== 'mouse' || e.button !== 0) return
    if (document.pointerLockElement !== box.current) lock()
  }

  const busy = status === 'run' || status === 'pause'
  const kz = mode === 'kz'
  return (
    <div ref={shell} className={full ? shellClass(full, win) : 'mx-auto max-w-[900px]'}>
      <div className={full ? 'mx-auto' : ''} style={full ? { width: FULL_W } : undefined}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <IconToggle label={full ? 'Exit full screen' : 'Full screen'} title={`${full ? 'Exit full screen' : 'Full screen'} (F)`} onClick={toggleFull}>
            <IconSwap k={full ? 'in' : 'out'}>{full ? <CornersInIcon size={18} weight="bold" /> : <CornersOutIcon size={18} weight="bold" />}</IconSwap>
          </IconToggle>
          <div className="ml-auto flex items-baseline gap-6">
            {kz && (
              <span className="num text-sm text-muted" title="Checkpoint">
                cp <span ref={cpEl} className="inline-block min-w-[2ch] text-ink" />
              </span>
            )}
            <span ref={distEl} className="num inline-block min-w-[5ch] text-right text-3xl text-accent">
              0 m
            </span>
          </div>
        </div>

        <div
          ref={box}
          className={`relative ${full ? 'mt-4' : 'mt-6'} touch-none select-none overflow-hidden rounded-xl border border-line bg-surface ${status === 'run' ? 'cursor-crosshair' : ''}`}
          onPointerDown={onPointerDown}
          onContextMenu={(e) => busy && e.preventDefault()}
        >
          <canvas ref={canvas} className="block w-full" style={{ aspectRatio: `${VW} / ${VH}` }} aria-label="Game view" />
          {/* Crosshair dot + speed (units / s), like the classic movement HUDs. */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/85 shadow-[0_0_0_1px_rgba(0,0,0,0.5)]" />
          <p className="num pointer-events-none absolute inset-x-0 bottom-[7%] text-center text-2xl font-semibold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.7)] md:text-3xl">
            <span ref={speedEl}>0</span>
          </p>
          {/* Teleport / checkpoint flash (none under reduced motion). */}
          <div ref={flashEl} className="pointer-events-none absolute inset-0 bg-white opacity-0" />
          <AnimatePresence>
            {note && busy && (
              <motion.p
                key={note.id}
                className="pointer-events-none absolute inset-x-0 top-[22%] flex justify-center"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25, ease: EASE }}
              >
                <span className="num rounded-full bg-surface/85 px-3 py-1 text-sm font-medium text-ink">{note.text}</span>
              </motion.p>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {status !== 'run' && (
              <motion.div
                key="overlay"
                className={`absolute inset-0 grid place-items-center ${status === 'idle' ? 'bg-surface/45' : 'bg-surface/80'}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                <Swap k={status}>
                  {noGL ? (
                    <p className="text-sm text-muted">Needs WebGL.</p>
                  ) : status === 'over' && final ? (
                    <div className="text-center">
                      <p className="text-2xl font-semibold tracking-tight">{TEXT.surf.fell}</p>
                      <p className="num mt-1 text-muted">
                        {final.m} m, top speed {final.top}
                      </p>
                      <Button className="mt-4" onClick={start}>
                        Play again
                      </Button>
                      <p className="mt-2 text-xs text-muted">or press Enter</p>
                    </div>
                  ) : status === 'pause' ? (
                    <div className="text-center">
                      <p className="text-2xl font-semibold tracking-tight">Paused</p>
                      <div className="mt-4 flex justify-center gap-2">
                        <Button onClick={resume}>Resume</Button>
                        <Button variant="ghost" className="bg-surface" onClick={kz ? restart : finish}>
                          {kz ? 'New course' : 'End run'}
                        </Button>
                      </div>
                      <p className="mt-2 text-xs text-muted">Enter resumes</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm text-muted">{TEXT[mode].tip}</p>
                      {coarse && <p className="mt-1 text-xs text-muted">Needs a keyboard and mouse.</p>}
                      <div className="mt-4 flex justify-center gap-2">
                        <Button className="h-11 px-6" onClick={start}>
                          {kz && saved ? `Continue checkpoint ${saved.stage}` : 'Play'}
                        </Button>
                        {!full && (
                          <Button variant="ghost" className="h-11 bg-surface" onMouseDown={(e) => e.preventDefault()} onClick={toggleFull}>
                            <CornersOutIcon size={16} weight="bold" />
                            Full screen
                          </Button>
                        )}
                      </div>
                      {kz && saved && (
                        // Mouse click keeps focus off it, so Enter still plays.
                        <button
                          type="button"
                          className="mt-3 block w-full text-xs text-muted underline-offset-2 transition-colors hover:text-ink hover:underline"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={resetCp}
                        >
                          Reset checkpoint
                        </button>
                      )}
                      <p className="mt-2 text-xs text-muted">or press Enter</p>
                    </div>
                  )}
                </Swap>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {!full && (
        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted">
          <Kbd>W</Kbd>
          <Kbd>A</Kbd>
          <Kbd>S</Kbd>
          <Kbd>D</Kbd> move. Mouse looks.{' '}
          <span>
            <Kbd>Space</Kbd>,
          </span>{' '}
          wheel or middle click jump. <Kbd>Esc</Kbd> pause. <Kbd>F</Kbd> full screen.
        </p>
      )}
    </div>
  )
}

export const SurferGame = () => <StrafeGame mode="surf" />
export const ParkourGame = () => <StrafeGame mode="kz" />
