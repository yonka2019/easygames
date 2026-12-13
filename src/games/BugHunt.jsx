import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CornersInIcon, CornersOutIcon, VideoCameraIcon, VideoCameraSlashIcon } from '@phosphor-icons/react'
import { useGame } from '../components/GameFrame'
import { Button, EASE, IconSwap, IconToggle, Kbd, Segmented, Swap } from '../components/ui'
import { clearValue, getValue, setValue } from '../lib/store'
import { VH, VW, createView, jumpPad, palette, touchScale } from './bugHuntArt'
import { newGame, step } from './bugHuntLogic'
import { fullWidth, shellClass, useFullScreen } from './useFullScreen'

// Bug hunt: first-person bug zapping in a 3D grid world (rules in bugHuntLogic, drawing in bugHuntArt / bugHuntGL).
// Arena = waves in one room, score = the top wave reached. Maze = gate after gate (keys open it), each level harder,
// score = levels cleared (counted from level 1, also when you Continue from a saved level).
// The world lives in a ref and is stepped by a rAF loop; React state only holds the status and the HUD numbers.
const MODES = [
  { value: 'arena', label: 'Arena' }, // score = top wave (slot 'bughunt:arena'; the old 'survival' slot held kills)
  { value: 'mazes', label: 'Maze' },
]
const SENS = 0.0026 // rad per mouse pixel
const TOUCH_SENS = 0.009
const PAD = 44 // px of thumb travel for full speed
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']
// Soft tick for numbers that change (re-keyed on each new value).
const tick = { initial: { opacity: 0.35, y: -4 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.2, ease: EASE } }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
// A real mouse click (not Enter on the button, not a tap): the only start that should grab the pointer.
const DEATH = 1.1 // s the death fall plays before the result
const kills = (n) => `${n} kill${n === 1 ? '' : 's'}`
const levels = (n) => `${n} level${n === 1 ? '' : 's'}`
const byMouse = (e) => !!e && e.detail > 0 && !['touch', 'pen'].includes(e.nativeEvent?.pointerType)
// Full screen = the game column (bar + view) at ≈85% of the screen (useFullScreen); the view keeps 16:10.
const FULL_W = fullWidth(VW / VH)

export default function BugHunt() {
  const { report, ended, setVariant, variant } = useGame()
  const mode = variant || 'arena'
  const rules = mode === 'mazes' ? 'mazes' : 'survival' // the rules' own name for the arena
  const reduce = useReducedMotion()
  const box = useRef(null)
  const scene = useRef(null) // 3D world
  const hudLayer = useRef(null) // crosshair, health, minimap (above the world)
  const view = useRef(null)
  const game = useRef(null)
  if (!game.current) game.current = newGame(rules)
  const colors = useRef(null)
  // fire = held (mouse / touch), tap = one shot queued by a fresh press, so a press and release between two frames still zaps.
  // jump = a fresh Space / wheel press this frame, hop = the touch jump button held (hops on every landing).
  const inp = useRef({ keys: new Set(), look: 0, lookY: 0, fire: false, tap: false, jump: false, hop: null, touch: false, stick: null, aim: null })
  const coarse = useRef(!!window.matchMedia?.('(pointer: coarse)').matches) // touch screen: show the jump button before the first touch
  const jumpK = useRef(0) // touch jump button press, eased
  const touchT = useRef(1) // touch control scale (smaller in full screen), set per frame
  const fx = useRef(true)
  fx.current = !reduce
  // Camera setting (saved, default off): on = bob, lean, kick, shake, landing dip. camK eases toward it, so a change mid-run glides.
  const [cam, setCam] = useState(() => getValue('bughuntCam', false) === true)
  const camOn = useRef(cam)
  camOn.current = cam && !reduce
  const camK = useRef(camOn.current ? 1 : 0)
  const pausedAt = useRef(0)
  const statusRef = useRef('idle')
  const [status, setStatus] = useState('idle') // idle | run | pause | over
  const [hud, setHud] = useState({ kills: 0, wave: 0, got: 0, need: 0 })
  // Maze: the level reached last (saved; Play continues there, "From level 1" starts over).
  const [saved, setSaved] = useState(() => Math.max(1, getValue('bughuntLevel', 1) | 0))
  const savedRef = useRef(saved)
  savedRef.current = saved
  const keepLevel = (n) => {
    setValue('bughuntLevel', n)
    setSaved(n)
  }
  const [note, setNote] = useState(null) // { id, text }: key grabbed, gate open, gate locked
  const hudRef = useRef(hud)
  const [banner, setBanner] = useState(0)
  const [fade, setFade] = useState(0) // maze level the gate fade plays for (0 = none); set once per gate
  const [final, setFinal] = useState(null)

  const setStat = (s) => {
    statusRef.current = s
    setStatus(s)
  }

  const draw = useCallback(() => {
    if (!view.current) return
    if (!colors.current) colors.current = palette()
    const i = inp.current
    // fullRef comes from useFullScreen below (read only when a frame is drawn, after render).
    touchT.current = touchScale(scene.current?.clientWidth, fullRef.current)
    view.current.draw(game.current, colors.current, { fx: fx.current, cam: camK.current, stick: i.stick, jump: i.touch || coarse.current ? jumpK.current : null, ts: touchT.current })
  }, [])

  const flipCam = () => {
    const on = !cam
    setCam(on)
    setValue('bughuntCam', on)
  }

  const clearInput = () => {
    const i = inp.current
    i.keys.clear()
    i.look = 0
    i.lookY = 0
    i.fire = false
    i.tap = false
    i.jump = false
    i.hop = null
    i.stick = null
    i.aim = null
    jumpK.current = 0
  }

  const lock = () => {
    try {
      box.current?.requestPointerLock?.()?.catch?.(() => {})
    } catch {
      // No pointer lock (old browser, denied): the arrow keys still turn.
    }
  }

  // level: maze level to start on (default: the saved one = Continue; 1 = From level 1).
  const start = useCallback(
    (e, level) => {
      const lv = mode === 'mazes' ? (level ?? savedRef.current) : 1
      if (mode === 'mazes' && level === 1 && savedRef.current !== 1) keepLevel(1)
      // The map behind the start panel is the one you play (only a used, other-mode or other-level map is replaced).
      const g = game.current
      if (statusRef.current !== 'idle' || g.mode !== rules || g.t > 0 || (mode === 'mazes' && g.wave !== lv)) game.current = newGame(rules, Math.random, lv)
      clearInput()
      hudRef.current = { kills: 0, wave: 0, got: 0, need: 0 }
      setHud(hudRef.current)
      setBanner(0)
      setNote(null)
      setFade(0)
      colors.current = palette()
      setStat('run')
      if (byMouse(e)) lock()
    },
    [mode],
  )

  const pause = useCallback(() => {
    if (statusRef.current !== 'run' || game.current.over) return // not while the death plays out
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

  // Leaving full screen (any way) pauses a run: the view jumps back to page size under the player.
  const { shell, full, fullRef, win, winRef, setWin, toggle: toggleFull } = useFullScreen(pause)

  // Ends a run (death or End run): score, result panel, free the mouse.
  // Score = top wave reached (arena) or levels cleared (maze); none → ended().
  const finish = useCallback(
    (g) => {
      const score = g.wave - (g.mode === 'mazes' ? 1 : 0) // maze: levels cleared; arena: top wave reached
      let isNew = false
      if (score > 0) isNew = report(score).isNew
      else ended()
      setFinal({ mode: g.mode, over: g.over, kills: g.kills, wave: g.wave, score, acc: g.shots ? Math.round((g.hits / g.shots) * 100) : 0, isNew })
      clearInput()
      document.exitPointerLock?.()
      setStat('over')
    },
    [report, ended],
  )

  const endRun = useCallback(() => {
    if (statusRef.current !== 'pause') return
    game.current.over = 'quit'
    finish(game.current)
  }, [finish])

  // A new mode = a fresh map behind the start panel (the maze: the level Play continues on).
  useEffect(() => {
    game.current = newGame(rules, Math.random, mode === 'mazes' ? savedRef.current : 1)
    hudRef.current = { kills: 0, wave: 0, got: 0, need: 0 }
    setHud(hudRef.current)
    setStat('idle')
    draw()
  }, [mode, draw])

  // Main loop: runs only while playing. Delta is clamped so a background tab doesn't teleport the bugs.
  useEffect(() => {
    if (status !== 'run') return
    let id
    let last = performance.now()
    let n = 0
    const loop = (now) => {
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000))
      last = now
      if (++n % 30 === 0) colors.current = palette()
      const g = game.current
      const i = inp.current
      const k = i.keys
      const on = (...codes) => (codes.some((c) => k.has(c)) ? 1 : 0)
      const wasLocked = g.locked
      if (!g.over) {
        step(
          g,
          {
            fwd: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - (i.stick ? i.stick.dy : 0),
            strafe: on('KeyD') - on('KeyA') + (i.stick ? i.stick.dx : 0),
            turn: on('ArrowRight') - on('ArrowLeft'),
            look: i.look,
            lookY: i.lookY,
            fire: i.fire || i.tap || k.has('KeyJ'),
            assist: i.touch,
            jump: i.jump,
            hop: !!i.hop,
          },
          dt,
        )
      }
      // Killed: the fall plays out first (g.die = s since the bite; drawn by the view). None under reduced motion.
      if (g.over === 'dead' && fx.current) g.die = (g.die || 0) + dt
      i.look = 0
      i.lookY = 0
      i.tap = false
      i.jump = false
      camK.current += ((camOn.current ? 1 : 0) - camK.current) * Math.min(1, dt * 8)
      jumpK.current += ((i.hop ? 1 : 0) - jumpK.current) * Math.min(1, dt * 20)
      draw()
      const h = hudRef.current
      if (h.kills !== g.kills || h.wave !== g.wave || h.got !== g.got || h.need !== g.need) {
        if (h.wave !== g.wave) {
          setBanner(g.wave)
          if (g.mode === 'mazes' && g.wave > 1 && fx.current) setFade(g.wave)
          if (g.mode === 'mazes' && g.wave !== savedRef.current) keepLevel(g.wave) // Continue starts here next time
        } else if (g.got > h.got) setNote({ id: performance.now(), text: g.got >= g.need ? 'Gate open' : `Key ${g.got}/${g.need}` })
        hudRef.current = { kills: g.kills, wave: g.wave, got: g.got, need: g.need }
        setHud(hudRef.current)
      }
      if (g.locked === 1 && !wasLocked) {
        const left = g.need - g.got
        setNote({ id: performance.now(), text: `Locked: ${left} key${left === 1 ? '' : 's'} left` })
      }
      if (g.over && !(g.over === 'dead' && fx.current && g.die < DEATH)) {
        finish(g)
        return
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [status, draw, finish])

  // The wave banner and the notes leave by themselves.
  useEffect(() => {
    if (!banner) return
    const id = setTimeout(() => setBanner(0), 1500)
    return () => clearTimeout(id)
  }, [banner])
  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), 1400)
    return () => clearTimeout(id)
  }, [note])

  useEffect(() => {
    view.current = createView(scene.current, hudLayer.current)
    const repaint = () => {
      colors.current = palette()
      draw()
    }
    repaint()
    const ro = new ResizeObserver(repaint)
    ro.observe(scene.current)
    const mo = new MutationObserver(repaint)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
      view.current.dispose()
      view.current = null
    }
  }, [draw])

  // Mouse wheel and middle click = jump too (each wheel notch is a fresh press; spinning it times bunny hops).
  // While playing they never scroll the page, wherever the pointer is (window listeners, not passive). Over the view,
  // a middle click never starts the browser's auto-scroll, playing or not.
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
      e.preventDefault() // no auto-scroll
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
      // Window mode has no browser Esc: Esc leaves it when not playing. Not the Esc that just paused the run
      // (under pointer lock the browser frees the mouse first, and this keydown may land after that pause).
      if (e.code === 'Escape' && winRef.current && s !== 'run' && !e.repeat && performance.now() - pausedAt.current > 300) {
        e.preventDefault()
        setWin(false)
        return
      }
      const go = e.code === 'Enter' || e.code === 'NumpadEnter'
      if (s === 'run') {
        if (MOVE_KEYS.includes(e.code)) {
          e.preventDefault() // arrows and Space would scroll the page
          // Space = jump (a fresh press only: holding it never hops by itself), J = zap.
          if (e.code === 'Space' && !e.repeat) inp.current.jump = true
          if (e.code === 'KeyJ' && !e.repeat) inp.current.tap = true
          inp.current.keys.add(e.code)
        } else if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) pause()
        return
      }
      // A focused button handles its own Enter / Space.
      if (e.repeat || e.target.closest?.('button, input, textarea, select')) return
      // Not Esc: under pointer lock the browser takes Esc to free the mouse, and its keydown may land after that pause.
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
      inp.current.look += clamp(e.movementX, -150, 150) * SENS
      inp.current.lookY -= clamp(e.movementY, -150, 150) * SENS
    }
    // Esc frees the mouse (the browser's own key): that is the pause.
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
  }, [start, pause, resume, toggleFull, winRef, setWin])

  // Mouse: click grabs the pointer and zaps. Touch: left half = move pad, right half = drag to turn, hold to zap.
  const onPointerDown = (e) => {
    if (statusRef.current !== 'run') return
    const i = inp.current
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return
      if (document.pointerLockElement !== box.current) lock()
      i.touch = false
      i.fire = true
      i.tap = true
      return
    }
    i.touch = true
    const r = box.current.getBoundingClientRect()
    box.current.setPointerCapture?.(e.pointerId)
    // Jump button (a little bigger to hit than it looks): held = hop on every landing.
    const vx = ((e.clientX - r.left) / r.width) * VW
    const vy = ((e.clientY - r.top) / r.height) * VH
    const jp = jumpPad(touchT.current)
    if (!i.hop && Math.hypot(vx - jp.x, vy - jp.y) < jp.r * 1.4) {
      i.hop = { id: e.pointerId }
      i.jump = true
      return
    }
    if (e.clientX < r.left + r.width / 2) {
      if (!i.stick) i.stick = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x0: ((e.clientX - r.left) / r.width) * VW, y0: ((e.clientY - r.top) / r.height) * VH, dx: 0, dy: 0 }
    } else if (!i.aim) {
      i.aim = { id: e.pointerId, x: e.clientX }
      i.fire = true
      i.tap = true
    }
  }
  const onPointerMove = (e) => {
    const i = inp.current
    if (i.stick?.id === e.pointerId) {
      i.stick.dx = clamp((e.clientX - i.stick.cx) / PAD, -1, 1)
      i.stick.dy = clamp((e.clientY - i.stick.cy) / PAD, -1, 1)
    } else if (i.aim?.id === e.pointerId) {
      i.look += (e.clientX - i.aim.x) * TOUCH_SENS
      i.aim.x = e.clientX
    }
  }
  const onPointerUp = (e) => {
    const i = inp.current
    if (e.pointerType === 'mouse') i.fire = false
    else if (i.hop?.id === e.pointerId) i.hop = null
    else if (i.stick?.id === e.pointerId) i.stick = null
    else if (i.aim?.id === e.pointerId) {
      i.aim = null
      i.fire = false
    }
  }

  const busy = status === 'run' || status === 'pause'
  const maze = mode === 'mazes'
  const camShown = cam && !reduce
  // Maze: start over at level 1, or delete the saved level (asks first). Mouse clicks keep focus off them, so Enter
  // still continues.
  const resetCp = () => {
    if (!window.confirm('Delete the saved checkpoint?')) return
    clearValue('bughuntLevel')
    setSaved(1)
  }
  const link = 'text-xs underline-offset-2 transition-colors hover:underline'
  const fromOne = (
    <div className="mt-3 flex justify-center gap-4">
      <button type="button" className={`${link} text-muted hover:text-ink`} onMouseDown={(e) => e.preventDefault()} onClick={(e) => start(e, 1)}>
        From level 1
      </button>
      {/* Red: it deletes the saved level. */}
      <button type="button" className={`${link} text-danger hover:brightness-125`} onMouseDown={(e) => e.preventDefault()} onClick={resetCp}>
        Reset checkpoint
      </button>
    </div>
  )
  return (
    <div
      ref={shell}
      className={full ? shellClass(full, win) : 'mx-auto max-w-[900px]'}
    >
      <div className={full ? 'mx-auto' : ''} style={full ? { width: FULL_W } : undefined}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Segmented
              label="Mode"
              // Locked mid-run (the other option dims).
              options={MODES.map((m) => ({ ...m, disabled: busy && m.value !== mode }))}
              value={mode}
              onChange={(v) => !busy && setVariant(v)}
            />
            <IconToggle
              label="Camera motion"
              title={reduce ? 'Camera motion: off (reduced motion)' : `Camera motion: ${cam ? 'on' : 'off'}`}
              pressed={camShown}
              disabled={reduce}
              onClick={flipCam}
            >
              <IconSwap k={camShown ? 'on' : 'off'}>
                {camShown ? <VideoCameraIcon size={18} weight="bold" /> : <VideoCameraSlashIcon size={18} weight="bold" />}
              </IconSwap>
            </IconToggle>
            <IconToggle label={full ? 'Exit full screen' : 'Full screen'} title={`${full ? 'Exit full screen' : 'Full screen'} (F)`} onClick={toggleFull}>
              <IconSwap k={full ? 'in' : 'out'}>{full ? <CornersInIcon size={18} weight="bold" /> : <CornersOutIcon size={18} weight="bold" />}</IconSwap>
            </IconToggle>
          </div>
          {/* ml-auto: wrapped under the buttons (phones), the numbers stay right. */}
          <div className="ml-auto flex items-baseline gap-6">
            {/* Fixed-width numbers: a digit coming or going never shifts the row. */}
            {maze && hud.need > 0 && (
              <motion.span className="num text-sm text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, ease: EASE }}>
                keys{' '}
                <motion.span key={hud.got} {...tick} className={`inline-block min-w-[3ch] ${hud.got >= hud.need ? 'text-accent' : ''}`}>
                  {hud.got}/{hud.need}
                </motion.span>
              </motion.span>
            )}
            <span className="num text-sm text-muted">
              kills{' '}
              <motion.span key={hud.kills} {...tick} className="inline-block min-w-[2ch]">
                {hud.kills}
              </motion.span>
            </span>
            {/* The big number = what the score counts: the level (maze) or the wave (arena). */}
            <motion.span key={hud.wave} {...tick} className="num inline-block min-w-[4ch] text-right text-3xl text-accent">
              {maze ? 'Lv' : 'Wave'} {hud.wave || '–'}
            </motion.span>
          </div>
        </div>

        <div
          ref={box}
          className={`relative ${full ? 'mt-4' : 'mt-6'} touch-none select-none overflow-hidden rounded-xl border border-line bg-surface ${status === 'run' ? 'cursor-crosshair' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={(e) => busy && e.preventDefault()}
        >
          <canvas ref={scene} className="block w-full" style={{ aspectRatio: `${VW} / ${VH}` }} aria-label="Game view" />
          <canvas ref={hudLayer} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
          <AnimatePresence>
            {/* Stays through a pause (under the pause panel), so a quick resume never replays it. */}
            {banner > 0 && busy && (
              <motion.p
                key={banner}
                className="pointer-events-none absolute inset-x-0 top-[14%] text-center text-2xl font-semibold tracking-tight text-accent md:text-3xl"
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3, ease: EASE }}
              >
                {maze ? 'Level' : 'Wave'} {banner}
              </motion.p>
            )}
          </AnimatePresence>
          {/* Maze notes: a key grabbed, the gate open, the gate still locked. */}
          <AnimatePresence>
            {note && busy && (
              <motion.p
                key={note.id}
                className="pointer-events-none absolute inset-x-0 top-[27%] flex justify-center"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25, ease: EASE }}
              >
                <span className="num rounded-full bg-surface/85 px-3 py-1 text-sm font-medium text-ink">{note.text}</span>
              </motion.p>
            )}
          </AnimatePresence>
          {/* A new maze level comes in out of a short fade (the map swaps under it). Plays once per gate, never
              under reduced motion (it would flash for a frame). */}
          <AnimatePresence>
            {fade > 0 && busy && !reduce && (
              <motion.div
                key={`fade${fade}`}
                className="pointer-events-none absolute inset-0 bg-bg"
                initial={{ opacity: 1 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                onAnimationComplete={() => setFade(0)}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>
            {status !== 'run' && (
              <motion.div
                key="overlay"
                className={`absolute inset-0 grid place-items-center ${status === 'idle' ? 'bg-surface/55' : 'bg-surface/80'}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.2, ease: EASE }}
              >
                <Swap k={status}>
                  {status === 'over' && final ? (
                    <div className="text-center">
                      <p className="text-2xl font-semibold tracking-tight">{final.over === 'quit' ? 'Run ended' : 'The bugs got you'}</p>
                      <p className="num mt-1 text-muted">
                        {final.mode === 'mazes'
                          ? `${levels(final.score)} cleared, ${kills(final.kills)}`
                          : `${final.wave ? `Wave ${final.wave}, ` : ''}${kills(final.kills)}`}
                        {final.isNew ? ', new best' : ''}
                      </p>
                      <p className="num mt-1 text-sm text-muted">{final.acc}% hits</p>
                      <Button className="mt-4" onClick={start}>
                        {maze && saved > 1 ? `Retry level ${saved}` : 'Play again'}
                      </Button>
                      {maze && saved > 1 && fromOne}
                      <p className="mt-2 text-xs text-muted">or press Enter</p>
                    </div>
                  ) : status === 'pause' ? (
                    <div className="text-center">
                      <p className="text-2xl font-semibold tracking-tight">Paused</p>
                      <div className="mt-4 flex justify-center gap-2">
                        <Button onClick={resume}>Resume</Button>
                        <Button variant="ghost" className="bg-surface" onClick={endRun}>
                          End run
                        </Button>
                      </div>
                      <p className="mt-2 text-xs text-muted">Enter resumes</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm text-muted">{maze ? 'Grab the keys, reach the gate.' : 'Zap every wave. Reach the highest one.'}</p>
                      <div className="mt-4 flex justify-center gap-2">
                        <Button className="h-11 px-6" onClick={start}>
                          {maze && saved > 1 ? `Continue level ${saved}` : 'Play'}
                        </Button>
                        {!full && (
                          // Mouse click keeps focus off it, so Enter still plays (not full screen again).
                          <Button variant="ghost" className="h-11 bg-surface" onMouseDown={(e) => e.preventDefault()} onClick={toggleFull}>
                            <CornersOutIcon size={16} weight="bold" />
                            Full screen
                          </Button>
                        )}
                      </div>
                      {maze && saved > 1 && fromOne}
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
        <>
          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted">
            <Kbd>W</Kbd>
            <Kbd>A</Kbd>
            <Kbd>S</Kbd>
            <Kbd>D</Kbd> move. Mouse looks, <Kbd>←</Kbd>
            <Kbd>→</Kbd> turn. Click or <Kbd>J</Kbd> zap. {/* The comma sits with the key: the flex gap would split them. */}
            <span>
              <Kbd>Space</Kbd>,
            </span>{' '}
            wheel or middle click jump. <Kbd>Esc</Kbd> pause. <Kbd>F</Kbd> full screen.
          </p>
        </>
      )}
    </div>
  )
}
