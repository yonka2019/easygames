import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

// Full screen for a game column (bar + view), shared by Bug hunt, Surfer and Parkour. The column sits at ≈85% of the
// screen, centered on the page colour (100% felt too much). Browser full screen first (or Safari's prefixed one);
// where a page can't have it (iPhone, embedded views, a refused request) the column fills the window instead (`win`,
// `html[data-full]` stops the page scroll).
export const FULL = 0.85
// Width of the column for a view of this w / h ratio (4rem = the bar + its gap), in the shell's container units.
export const fullWidth = (ratio) => `min(${FULL * 100}cqw, calc((${FULL * 100}cqh - 4rem) * ${ratio}))`
export const shellClass = (full, win) =>
  full ? `flex flex-col justify-center bg-bg p-4 [container-type:size] ${win ? 'fixed inset-0 z-50' : ''}` : ''
const fsElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null

// onLeave: called when full screen ends (any way: button, F, Esc), after the page scroll is put back.
export function useFullScreen(onLeave) {
  const shell = useRef(null)
  const [apiFull, setApiFull] = useState(false)
  const [win, setWin] = useState(false)
  const winRef = useRef(false)
  winRef.current = win
  const full = apiFull || win
  const fullRef = useRef(false) // for draw loops
  fullRef.current = full
  // The page loses its scroll while the game is lifted out (it gets shorter): put it back on the way out.
  const scrollAt = useRef(0)

  const toggle = useCallback(() => {
    if (winRef.current) return setWin(false)
    if (fsElement()) {
      const exit = document.exitFullscreen ?? document.webkitExitFullscreen
      Promise.resolve(exit?.call(document)).catch(() => {})
      return
    }
    scrollAt.current = window.scrollY
    const el = shell.current
    const req = el?.requestFullscreen ?? el?.webkitRequestFullscreen
    if (!req || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return setWin(true)
    try {
      Promise.resolve(req.call(el)).catch(() => setWin(true))
    } catch {
      setWin(true)
    }
  }, [])

  // Layout effect: the scroll is back before the page-size view is painted.
  const was = useRef(false)
  useLayoutEffect(() => {
    if (was.current && !full) {
      window.scrollTo(0, scrollAt.current)
      onLeave?.()
    }
    was.current = full
  }, [full, onLeave])

  useEffect(() => {
    if (!win) return
    const html = document.documentElement
    html.dataset.full = ''
    return () => delete html.dataset.full
  }, [win])

  // The browser's full screen comes and goes by itself too (Esc).
  useEffect(() => {
    const change = () => setApiFull(fsElement() === shell.current)
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('webkitfullscreenchange', change)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('webkitfullscreenchange', change)
      if (fsElement() === shell.current) Promise.resolve((document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)).catch(() => {})
    }
  }, [])

  return { shell, full, fullRef, win, winRef, setWin, toggle }
}
