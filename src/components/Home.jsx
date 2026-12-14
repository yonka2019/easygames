import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ShuffleIcon, ArrowRightIcon } from '@phosphor-icons/react'
import { GAMES, GROUPS } from '../games/registry'
import { getBest, hasScores, resetAll } from '../lib/store'
import { gameHref } from '../lib/route'
import { pick, shuffle } from '../lib/util'
import { Button } from './ui'
import { HeroShowcase } from './HeroShowcase'
import { COVERS } from './demos'

const SPAN = {
  feature: 'sm:col-span-2 sm:row-span-2',
  wide: 'sm:col-span-2',
  full: 'sm:col-span-2 lg:col-span-4',
}

// Bento items in registry order: a game, or a group box (all its games, placed where the first one is).
const ITEMS = GAMES.reduce((list, g) => {
  if (!g.group) list.push({ key: g.id, games: [g] })
  else if (!list.some((it) => it.group === g.group)) {
    list.push({ key: `group:${g.group}`, group: g.group, games: GAMES.filter((x) => x.group === g.group) })
  }
  return list
}, [])

const SAMPLE = 'there will be time to think about it later'

// Hero intro plays once per visit, not on every return to home.
let introPlayed = false
const EASE = [0.16, 1, 0.3, 1]
const rise = (delay) => ({
  initial: { opacity: 0, y: 24, filter: 'blur(8px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.8, delay, ease: EASE },
})

// Green glow hops between random tiles. Picked once and kept still under reduced motion.
const LIT_COUNT = 1
const LIT_EVERY = 4000

function pickLit(prev = []) {
  const fresh = shuffle(GAMES.map((g) => g.id).filter((id) => !prev.includes(id)))
  return fresh.slice(0, LIT_COUNT)
}

function useLit() {
  const reduce = useReducedMotion()
  const [lit, setLit] = useState(pickLit)
  useEffect(() => {
    if (reduce) return
    const id = setInterval(() => setLit(pickLit), LIT_EVERY)
    return () => clearInterval(id)
  }, [reduce])
  return lit
}

function Tile({ game, best, index, lit, wait }) {
  const Icon = game.icon
  const feature = game.size === 'feature'
  const Cover = COVERS[game.id]
  return (
    <motion.a
      href={gameHref(game.id)}
      onPointerEnter={() => game.Component.preload?.()}
      onFocus={() => game.Component.preload?.()}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.5, delay: wait + index * 0.035, ease: [0.16, 1, 0.3, 1] } }}
      // Lift via Motion, not CSS: a CSS transition on transform fights Motion's own transform updates.
      whileHover={{ y: -2, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] } }}
      className={`group relative isolate flex ${Cover ? 'min-h-[300px] sm:min-h-[220px]' : 'min-h-[176px]'} flex-col overflow-hidden rounded-xl border p-5 transition-[border-color] duration-[1200ms] hover:border-accent/60 hover:duration-300 motion-reduce:transition-none md:p-6 bg-surface ${lit ? 'border-accent/25' : 'border-line'} ${SPAN[game.size] ?? ''}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 -z-10 bg-accent/[0.07] transition-opacity duration-[1200ms] ease-in-out motion-reduce:transition-none ${lit ? 'opacity-100' : 'opacity-0'}`}
      />
      {game.tone === 'dots' && (
        <div className="dot-grid pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
      )}
      {game.tone === 'lines' && (
        <div className="line-grid pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_top_left,black,transparent_65%)]" />
      )}
      {Cover && (
        // Live game window: top band on phones, right side from sm up, fading into the tile. No hover zoom: a scaled
        // canvas blurs.
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[62%] overflow-hidden [mask-image:linear-gradient(to_bottom,black_72%,transparent)] sm:inset-y-0 sm:left-auto sm:h-auto sm:w-[66%] sm:[mask-image:linear-gradient(to_right,transparent,black_40%)]"
        >
          <Cover />
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <span className="grid size-11 place-items-center rounded-xl border border-line bg-bg/60 text-accent">
          <Icon size={22} weight="duotone" />
        </span>
        <ArrowRightIcon
          size={18}
          weight="bold"
          className="text-muted transition-transform duration-300 group-hover:translate-x-0.5 group-hover:text-accent"
        />
      </div>

      {feature && (
        <p className="num mt-8 hidden text-2xl leading-snug sm:block lg:text-3xl" aria-hidden="true">
          <span className="text-ink">{SAMPLE.slice(0, 19)}</span>
          <span className="relative caret-before text-muted/60">{SAMPLE[19]}</span>
          <span className="text-muted/60">{SAMPLE.slice(20)}</span>
        </p>
      )}

      <div className={`mt-auto pt-6 ${Cover ? 'sm:max-w-[40%]' : ''}`}>
        <h3 className={`font-semibold tracking-tight ${feature || Cover ? 'text-2xl md:text-3xl' : 'text-lg'}`}>{game.name}</h3>
        <p className="mt-1 text-sm text-muted">{game.blurb}</p>
        <p className={`num mt-3 text-sm ${best === null ? 'text-muted' : 'text-accent'}`}>
          {best === null ? 'No score yet' : `Best ${game.fmt(best)}`}
        </p>
      </div>
    </motion.a>
  )
}

// Full-width box holding a group's tiles (Casino). Same enter animation as a tile.
function GroupBox({ group, children, index, wait }) {
  const { name, note, icon: Icon } = GROUPS[group]
  return (
    <motion.section
      aria-label={name}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.5, delay: wait + index * 0.035, ease: [0.16, 1, 0.3, 1] } }}
      className="rounded-xl border border-line bg-surface-2/40 p-3 sm:col-span-2 md:p-4 lg:col-span-4"
    >
      <div className="flex items-center justify-between gap-3 px-1 pb-3 md:px-2">
        <h3 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Icon size={20} weight="duotone" className="text-accent" />
          {name}
        </h3>
        <span className="text-sm text-muted">{note}</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-4">{children}</div>
    </motion.section>
  )
}

const readBests = () => Object.fromEntries(GAMES.map((g) => [g.id, getBest(g.id, g.variant)]))

export function Home() {
  const [bests, setBests] = useState(readBests)

  const random = () => {
    window.location.hash = gameHref(pick(GAMES).id)
  }

  const reset = () => {
    if (!window.confirm('Delete all saved scores? This cannot be undone.')) return
    resetAll()
    setBests(Object.fromEntries(GAMES.map((g) => [g.id, null])))
    setStored(false)
  }
  const [stored, setStored] = useState(hasScores)
  // Read again once mounted: the game page left just now saves its last stretch (Parkour's live record) while it
  // unmounts, after this page's first render.
  useEffect(() => {
    setBests(readBests())
    setStored(hasScores())
  }, [])

  const lit = useLit()
  const [intro] = useState(() => !introPlayed)
  useEffect(() => {
    introPlayed = true
  }, [])
  const enter = (delay) => (intro ? rise(delay) : {})

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8">
      <section className="grid items-center gap-10 pb-16 pt-12 md:pt-20 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
        <div>
          <h1 className="text-4xl font-semibold leading-[1.05] tracking-tighter md:text-6xl">
            <motion.span className="block" {...enter(0.1)}>
              Play now.
            </motion.span>
            <motion.span className="block text-muted" {...enter(0.22)}>
              Beat your best.
            </motion.span>
          </h1>
          <motion.div {...enter(0.3)} className="mt-8 flex flex-wrap gap-3">
            <a
              href={gameHref('typing')}
              className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-5 text-sm font-medium text-accent-ink transition-transform hover:brightness-110 active:scale-[0.97]"
            >
              Start type race
            </a>
            <Button variant="ghost" onClick={random} className="h-11 px-5">
              <ShuffleIcon size={16} weight="bold" />
              Random game
            </Button>
          </motion.div>
        </div>
        <motion.div
          {...(intro && {
            initial: { opacity: 0, scale: 0.96, y: 16 },
            animate: { opacity: 1, scale: 1, y: 0 },
            transition: { duration: 0.9, delay: 0.5, ease: EASE },
          })}
        >
          <HeroShowcase />
        </motion.div>
      </section>

      <section className="pb-20">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 className="text-2xl font-semibold tracking-tight">All games</h2>
          <span className="num text-sm text-muted">{GAMES.length}</span>
        </div>
        <div className="grid grid-flow-dense grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ITEMS.map((it, i) => {
            const tile = (g, n) => (
              <Tile key={g.id} game={g} best={bests[g.id]} index={n} lit={lit.includes(g.id)} wait={intro ? 0.7 : 0} />
            )
            if (!it.group) return tile(it.games[0], i)
            return (
              <GroupBox key={it.key} group={it.group} index={i} wait={intro ? 0.7 : 0}>
                {it.games.map((g, n) => tile(g, i + n))}
              </GroupBox>
            )
          })}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-line py-8 text-sm text-muted">
        <span>Scores are saved in this browser only.</span>
        {stored && (
          <button type="button" onClick={reset} className="underline-offset-4 hover:text-danger hover:underline">
            Reset all scores
          </button>
        )}
      </footer>
    </div>
  )
}
