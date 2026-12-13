import { lazy } from 'react'
import {
  KeyboardIcon,
  MathOperationsIcon,
  LightningIcon,
  CrosshairIcon,
  NumpadIcon,
  SquaresFourIcon,
  TextAaIcon,
  PathIcon,
  BombIcon,
  CirclesFourIcon,
  CardsIcon,
  GridFourIcon,
  PokerChipIcon,
  CoinsIcon,
  SpinnerBallIcon,
  LadderSimpleIcon,
  MapPinIcon,
  CardsThreeIcon,
  SpadeIcon,
  ArrowsDownUpIcon,
  NumberEightIcon,
  HandPalmIcon,
  StrategyIcon,
  HorseIcon,
  CheckerboardIcon,
  DotsNineIcon,
  StackIcon,
  KanbanIcon,
  ClubIcon,
  DiceFiveIcon,
  SkullIcon,
  PulseIcon,
  WavesIcon,
  PersonSimpleRunIcon,
} from '@phosphor-icons/react'
import { fmtMs, fmtTime } from '../lib/util'
import { ClaudeFigure } from '../components/ClaudeFigure'
import Typing from './Typing.jsx' // eager: main game, no loading step on refresh

// lazy() plus preload(), so home tiles can fetch the chunk on hover before the click.
const lazyGame = (load) => Object.assign(lazy(load), { preload: load })

// Casino games (and Blackjack, which uses the same bank) share one chunk; each page renders it in a fixed mode.
const casino = (name) => lazyGame(() => import('./Casino.jsx').then((m) => ({ default: m[name] })))
const credits = (v) => `${v.toLocaleString()} credits`
const patience = (name) => lazyGame(() => import('./Patience.jsx').then((m) => ({ default: m[name] })))
// Surfer + Parkour share one chunk (one engine, a mode per page).
const strafe = (name) => lazyGame(() => import('./Strafe.jsx').then((m) => ({ default: m[name] })))
const inRow = (v) => `${v} in a row`
const moves = (v) => `${v} move${v === 1 ? '' : 's'}`
const turns = (v) => `${v} turn${v === 1 ? '' : 's'}`
// Bug hunt's shown name is a setting: runtime window.__ENV (Docker, /config.js) → build-time .env → default.
const pickName = (...vs) => vs.map((v) => (typeof v === 'string' ? v.trim() : '')).find(Boolean)
const BUGHUNT_NAME = pickName(window.__ENV?.bugHuntName, import.meta.env.VITE_BUGHUNT_NAME) || 'Bug hunt'

// Home group boxes: games with `group` render together in one full-width box.
export const GROUPS = {
  board: { name: 'Board', note: 'You vs PC', icon: StrategyIcon },
  cards: { name: 'Cards', note: 'Deal me in', icon: CardsThreeIcon },
  casino: { name: 'Casino', note: 'Play money', icon: PokerChipIcon },
}

// Order + size drive the home bento (4 cols on desktop). "feature" = 2x2, "wide" = 2x1, "full" = whole row.
export const GAMES = [
  {
    // The three live-cover games lead the home grid (full rows); the hero's first demo tab follows this order too.
    id: 'bughunt', name: BUGHUNT_NAME, blurb: 'Zap bugs in first person. Survive or escape.',
    cat: 'Reflex', icon: SkullIcon, size: 'full', tone: 'dots',
    // Maze variant is 'mazes' (levels cleared); the old 'maze' slot held seconds and is dropped by the store.
    // Arena variant is 'arena' (top wave reached); the old 'survival' slot held kills and is dropped by the store.
    better: 'high', variant: 'arena', vlabel: (v) => (v === 'mazes' ? 'maze' : 'arena'),
    fmt: (v, variant) => (variant === 'mazes' ? `${v} level${v === 1 ? '' : 's'}` : `wave ${v}`),
    Component: lazyGame(() => import('./BugHunt.jsx')),
  },
  {
    // Full row right under Bug hunt.
    id: 'dino', name: 'Claude run', blurb: 'Jump the cacti, dodge the bugs.',
    cat: 'Reflex', icon: ClaudeFigure, size: 'full', tone: 'lines',
    better: 'high', fmt: (v) => `${v.toLocaleString()} pts`,
    Component: lazyGame(() => import('./Dino.jsx')),
  },
  {
    // Full row with a live cover, right under Claude run (a full tile keeps the grid below without holes).
    id: 'pulse', name: 'Jumper', blurb: 'Rooftop parkour. Jump, slide, don\'t fall.',
    cat: 'Reflex', icon: PulseIcon, size: 'full', tone: 'dots',
    better: 'high', fmt: (v) => `${v.toLocaleString()} m`,
    Component: lazyGame(() => import('./PulseRun.jsx')),
  },
  {
    // A pair of wide tiles under Jumper (one row). First-person movement like the surf / KZ mods; endless. Score =
    // distance (Surfer: at the fall; Parkour: live, saved as you pass your best).
    id: 'surfer', name: 'Surfer', blurb: 'Surf endless ramps. Strafe to stay on.',
    cat: 'Reflex', icon: WavesIcon, size: 'wide', tone: 'lines',
    better: 'high', fmt: (v) => `${v.toLocaleString()} m`,
    Component: strafe('SurferGame'),
  },
  {
    id: 'parkour', name: 'Parkour', blurb: 'Endless jumps. Bhop, strafe, go far.',
    cat: 'Reflex', icon: PersonSimpleRunIcon, size: 'wide', tone: 'dots',
    better: 'high', fmt: (v) => `${v.toLocaleString()} m`,
    Component: strafe('ParkourGame'),
  },
  {
    // Under the three full rows (math / reaction / aim fill the space beside it: grid-flow-dense).
    id: 'typing', name: 'Type race', blurb: 'Type the words. Measure your WPM.',
    cat: 'Brain', icon: KeyboardIcon, size: 'feature', tone: 'plain',
    better: 'high', variant: '30', vlabel: (v) => `${v}s`, fmt: (v) => `${v} wpm`,
    Component: Typing,
  },
  {
    id: 'math', name: 'Math sprint', blurb: 'Solve as many as you can in 60s.',
    cat: 'Brain', icon: MathOperationsIcon, size: 'wide', tone: 'lines',
    better: 'high', variant: 'normal', fmt: (v) => `${v} solved`,
    Component: lazyGame(() => import('./MathSprint.jsx')),
  },
  {
    id: 'reaction', name: 'Reaction time', blurb: 'Click the moment it turns green.',
    cat: 'Reflex', icon: LightningIcon, tone: 'plain',
    better: 'low', fmt: fmtMs,
    Component: lazyGame(() => import('./Reaction.jsx')),
  },
  {
    id: 'aim', name: 'Aim trainer', blurb: 'Hit 30 targets fast.',
    cat: 'Reflex', icon: CrosshairIcon, tone: 'dots',
    better: 'low', fmt: fmtMs,
    Component: lazyGame(() => import('./Aim.jsx')),
  },
  {
    id: 'numbers', name: 'Number memory', blurb: 'Remember the longest number.',
    cat: 'Memory', icon: NumpadIcon, tone: 'dots',
    better: 'high', fmt: (v) => `${v} digits`,
    Component: lazyGame(() => import('./NumberMemory.jsx')),
  },
  {
    id: 'sequence', name: 'Sequence', blurb: 'Repeat the growing pattern.',
    cat: 'Memory', icon: SquaresFourIcon, tone: 'plain',
    better: 'high', fmt: (v) => `level ${v}`,
    Component: lazyGame(() => import('./Sequence.jsx')),
  },
  {
    id: 'word', name: 'Word guess', blurb: 'Find the 5-letter word in six tries.',
    cat: 'Puzzle', icon: TextAaIcon, size: 'wide', tone: 'plain',
    better: 'high', fmt: (v) => `${v} streak`,
    Component: lazyGame(() => import('./WordGuess.jsx')),
  },
  {
    id: 'snake', name: 'Snake', blurb: 'Eat, grow, avoid your tail.',
    cat: 'Classic', icon: PathIcon, size: 'wide', tone: 'lines',
    better: 'high', fmt: (v) => `${v} pts`,
    Component: lazyGame(() => import('./Snake.jsx')),
  },
  {
    id: 'mines', name: 'Minesweeper', blurb: 'Clear the field. Flag the mines.',
    cat: 'Classic', icon: BombIcon, tone: 'plain',
    better: 'low', variant: 'easy', fmt: (v) => fmtTime(v),
    Component: lazyGame(() => import('./Minesweeper.jsx')),
  },
  {
    id: 'chimp', name: 'Chimp test', blurb: 'Tap the hidden numbers in order.',
    cat: 'Memory', icon: CirclesFourIcon, tone: 'dots',
    better: 'high', fmt: (v) => `${v} numbers`,
    Component: lazyGame(() => import('./Chimp.jsx')),
  },
  {
    id: 'pairs', name: 'Memory pairs', blurb: 'Flip cards, match every pair.',
    cat: 'Memory', icon: CardsIcon, size: 'wide', tone: 'plain',
    better: 'low', fmt: (v) => `${v} moves`,
    Component: lazyGame(() => import('./Pairs.jsx')),
  },
  {
    id: '2048', name: '2048', blurb: 'Slide and merge to reach 2048.',
    cat: 'Classic', icon: GridFourIcon, size: 'wide', tone: 'plain',
    better: 'high', fmt: (v) => `${v.toLocaleString()} pts`,
    Component: lazyGame(() => import('./G2048.jsx')),
  },
  {
    id: 'chess', name: 'Chess', blurb: 'Checkmate the PC in the fewest moves.', group: 'board',
    cat: 'Classic', icon: HorseIcon, size: 'wide', tone: 'lines',
    better: 'low', variant: 'normal', fmt: moves,
    Component: lazyGame(() => import('./Chess.jsx')),
  },
  {
    id: 'checkers', name: 'Checkers', blurb: 'Jump every PC piece.', group: 'board',
    cat: 'Classic', icon: CheckerboardIcon, size: 'wide', tone: 'plain',
    better: 'low', variant: 'normal', fmt: moves,
    Component: lazyGame(() => import('./Checkers.jsx')),
  },
  {
    id: 'four', name: 'Four in a row', blurb: 'Line up four discs first.', group: 'board',
    cat: 'Classic', icon: DotsNineIcon, size: 'wide', tone: 'dots',
    better: 'low', variant: 'normal', fmt: moves,
    Component: lazyGame(() => import('./Four.jsx')),
  },
  {
    id: 'backgammon', name: 'Backgammon', blurb: 'Race all 15 checkers home.', group: 'board',
    cat: 'Classic', icon: DiceFiveIcon, size: 'wide', tone: 'lines',
    better: 'low', variant: 'normal', fmt: turns,
    Component: lazyGame(() => import('./Backgammon.jsx')),
  },
  {
    id: 'blackjack', name: 'Blackjack', blurb: 'Beat the dealer to 21.', group: 'cards',
    cat: 'Luck', icon: SpadeIcon, tone: 'dots',
    better: 'high', fmt: credits,
    Component: casino('BlackjackGame'),
  },
  {
    id: 'hilo', name: 'Higher or lower', blurb: 'Guess the next card.', group: 'cards',
    cat: 'Luck', icon: ArrowsDownUpIcon, tone: 'lines',
    better: 'high', fmt: (v) => `${v} streak`,
    Component: lazyGame(() => import('./HiLo.jsx')),
  },
  {
    id: 'eights', name: 'Crazy Eights', blurb: 'Empty your hand before the PC.', group: 'cards',
    cat: 'Classic', icon: NumberEightIcon, tone: 'plain',
    better: 'high', fmt: inRow,
    Component: lazyGame(() => import('./CrazyEights.jsx')),
  },
  {
    id: 'yaniv', name: 'Yaniv', blurb: 'Get to 7 or less, then call it.', group: 'cards',
    cat: 'Classic', icon: HandPalmIcon, tone: 'dots',
    better: 'high', fmt: inRow,
    Component: lazyGame(() => import('./Yaniv.jsx')),
  },
  {
    id: 'holdem', name: "Hold'em", blurb: "Texas hold'em vs three PCs.", group: 'cards',
    cat: 'Classic', icon: ClubIcon, size: 'wide', tone: 'lines',
    better: 'high', fmt: (v) => `${v} hand${v === 1 ? '' : 's'} won`,
    Component: lazyGame(() => import('./Holdem.jsx')),
  },
  {
    id: 'solitaire', name: 'Solitaire', blurb: 'Build four suits from ace to king.', group: 'cards',
    cat: 'Puzzle', icon: StackIcon, tone: 'lines',
    better: 'low', variant: '1', vlabel: (v) => `Draw ${v}`, fmt: (v) => fmtTime(v),
    Component: patience('SolitaireGame'),
  },
  {
    id: 'freecell', name: 'FreeCell', blurb: 'Every card face up. Four free cells.', group: 'cards',
    cat: 'Puzzle', icon: KanbanIcon, tone: 'plain',
    better: 'low', fmt: (v) => fmtTime(v),
    Component: patience('FreeCellGame'),
  },
  {
    id: 'slots', name: 'Slots', blurb: 'Spin three reels. Match to win.', group: 'casino',
    cat: 'Luck', icon: CoinsIcon, tone: 'dots',
    better: 'high', fmt: credits,
    Component: casino('SlotsGame'),
  },
  {
    id: 'roulette', name: 'Roulette', blurb: 'Spin the European wheel.', group: 'casino',
    cat: 'Luck', icon: SpinnerBallIcon, tone: 'lines',
    better: 'high', fmt: credits,
    Component: casino('RouletteGame'),
  },
  {
    id: 'levels', name: 'Levels', blurb: 'Climb high. One miss ends it.', group: 'casino',
    cat: 'Luck', icon: LadderSimpleIcon, tone: 'plain',
    better: 'high', fmt: (v) => `level ${v}`,
    Component: casino('LevelsGame'),
  },
  {
    id: 'pinpoint', name: 'Pinpoint', blurb: 'Find the number on a blank line.', group: 'casino',
    cat: 'Luck', icon: MapPinIcon, tone: 'dots',
    better: 'low', fmt: (v) => `${v} off`,
    Component: casino('PinpointGame'),
  },
]

// Old ids still open a game (Casino was one game with modes before v2.2).
const ALIAS = { casino: 'slots' }
export const byId = (id) => GAMES.find((g) => g.id === (ALIAS[id] ?? id))
