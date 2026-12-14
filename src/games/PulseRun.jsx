import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useGame } from '../components/GameFrame'
import { Button, EASE, Kbd, Swap } from '../components/ui'
import { getBest } from '../lib/store'
import { distance, newRun, step } from './pulseLogic'
import { VIEW_H, VIEW_W, palette, render } from './pulseArt'

// Jumper: endless 2D parkour over a void. You run by yourself: jump (again in the air = double jump), slide under
// low bars, don't fall. Score = tiles run (m). Rules in pulseLogic, drawing in pulseArt.
const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW']
const SLIDE_KEYS = ['ArrowDown', 'KeyS']
const CRASH = 0.75 // s the crash plays before the result

export default function PulseRun() {
  const { report, ended } = useGame()
  const reduce = useReducedMotion()
  const canvas = useRef(null)
  const run = useRef(null)
  if (!run.current) run.current = newRun()
  const colors = useRef(null)
  // hold / down = held now; press / downPress = a fresh press this frame (a tap between two frames still counts).
  const inp = useRef({ hold: false, down: false, press: false, downPress: false })
  const touches = useRef(new Map()) // pointer id → 'jump' | 'slide'
  const best = useRef(0)
  const fx = useRef(true)
  fx.current = !reduce
  const statusRef = useRef('idle')
  const [status, setStatus] = useState('idle') // idle | run | over
  const [final, setFinal] = useState({ score: 0, isNew: false })

  const setStat = (s) => {
    statusRef.current = s
    setStatus(s)
  }

  const draw = useCallback(() => {
    if (!canvas.current) return
    if (!colors.current) colors.current = palette()
    render(canvas.current, run.current, colors.current, { fx: fx.current, best: best.current })
  }, [])

  const start = useCallback(() => {
    run.current = newRun()
    best.current = getBest('pulse') ?? 0
    inp.current = { hold: false, down: false, press: false, downPress: false }
    touches.current.clear()
    colors.current = palette()
    setStat('run')
  }, [])

  // Main loop: runs only while playing. Delta is clamped so a background tab doesn't teleport the run.
  useEffect(() => {
    if (status !== 'run') return
    let id
    let last = performance.now()
    let n = 0
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000))
      last = now
      if (++n % 30 === 0) colors.current = palette()
      const g = run.current
      step(g, inp.current, dt)
      inp.current.press = false
      inp.current.downPress = false
      draw()
      // The crash plays out (burst), then the result. No burst under reduced motion: straight to it.
      if (g.dead && (g.dead > CRASH || !fx.current)) {
        const score = distance(g)
        let isNew = false
        if (score > 0) isNew = report(score).isNew
        else ended()
        setFinal({ score, isNew })
        setStat('over')
        return
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [status, draw, report, ended])

  useEffect(() => {
    const repaint = () => {
      colors.current = palette()
      draw()
    }
    repaint()
    const ro = new ResizeObserver(repaint)
    ro.observe(canvas.current)
    const mo = new MutationObserver(repaint)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [draw])

  const jump = useCallback((on) => {
    inp.current.hold = on
    if (on) inp.current.press = true
  }, [])
  const slide = useCallback((on) => {
    inp.current.down = on
    if (on) inp.current.downPress = true
  }, [])
  const letGo = () => {
    inp.current.hold = false
    inp.current.down = false
  }

  useEffect(() => {
    const down = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const s = statusRef.current
      const isJump = JUMP_KEYS.includes(e.code)
      if (isJump || SLIDE_KEYS.includes(e.code)) {
        // A focused button takes its own Space / Enter (no preventDefault: that would cancel its click).
        if (s !== 'run' && e.target.closest?.('button')) return
        e.preventDefault() // Space / arrows would scroll the page
        if (e.repeat) return
        if (s === 'run') (isJump ? jump : slide)(true)
        // Space starts (idle) or runs again (over).
        else if (isJump) start()
      } else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && s !== 'run' && !e.target.closest?.('button')) {
        e.preventDefault()
        start()
      }
    }
    const up = (e) => {
      if (JUMP_KEYS.includes(e.code)) inp.current.hold = false
      if (SLIDE_KEYS.includes(e.code)) inp.current.down = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', letGo)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', letGo)
    }
  }, [jump, slide, start])

  // Mouse: click = jump. Touch: right side = jump, left side = slide (each finger holds its own).
  const onPointerDown = (e) => {
    if (statusRef.current !== 'run') return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    const what = e.pointerType !== 'mouse' && e.clientX < r.left + r.width / 2 ? 'slide' : 'jump'
    touches.current.set(e.pointerId, what)
    ;(what === 'jump' ? jump : slide)(true)
  }
  const onPointerUp = (e) => {
    const what = touches.current.get(e.pointerId)
    touches.current.delete(e.pointerId)
    if (what && ![...touches.current.values()].includes(what)) (what === 'jump' ? jump : slide)(false)
  }

  return (
    <div className="mx-auto max-w-[900px]">
      <div
        className="relative touch-none select-none overflow-hidden rounded-xl border border-line bg-surface"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => status === 'run' && e.preventDefault()}
      >
        <canvas ref={canvas} className="block w-full" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }} aria-label="Jumper" />
        <AnimatePresence>
          {status !== 'run' && (
            <motion.div
              key="overlay"
              className={`absolute inset-0 grid place-items-center ${status === 'over' ? 'bg-surface/80' : 'bg-surface/40'}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, pointerEvents: 'none' }}
              transition={{ duration: 0.2, ease: EASE }}
            >
              <Swap k={status}>
                {status === 'over' ? (
                  <div className="text-center">
                    <p className="text-2xl font-semibold tracking-tight">Crashed</p>
                    <p className="num mt-1 text-muted">
                      {final.score.toLocaleString()} m{final.isNew ? ', new best' : ''}
                    </p>
                    <Button className="mt-4" onClick={start}>
                      Run again
                    </Button>
                    <p className="mt-2 text-xs text-muted">or press Enter</p>
                  </div>
                ) : (
                  <div className="text-center">
                    <p className="text-sm text-muted">Rooftop to rooftop. Don't fall.</p>
                    <Button className="mt-4 h-11 px-6" onClick={start}>
                      Run
                    </Button>
                    <p className="mt-2 text-xs text-muted">or press Space</p>
                  </div>
                )}
              </Swap>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted">
        <Kbd>Space</Kbd>
        <Kbd>↑</Kbd> or click: jump, again in the air = double jump. <Kbd>↓</Kbd> slide.
      </p>
    </div>
  )
}
