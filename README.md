# easygames

32 browser games: claude run, surfer + parkour (first-person surf ramps on a bending course / KZ jumps: bunny hop, air strafe, checkpoint pads with arrows, saved checkpoint; endless, no records, keyboard + mouse), jumper (endless 2D parkour: jump, double jump, slide; a new biome every 150 m, looping), bug hunt (first-person 3D, arena or endless maze levels with keys and continue, reset checkpoint, jump + bunny hop, full screen, camera motion on/off), board vs PC (chess, checkers, four in a row, backgammon), cards (blackjack, higher or lower, crazy eights, yaniv, hold'em, solitaire, freecell), casino (slots, roulette, levels, pinpoint), type race, math sprint, number memory, sequence, reaction time, aim trainer, chimp test, memory pairs, word guess, snake, minesweeper, 2048.

- Casino bets: 1 / 5 / 10 / 25 / 50 / 100 / All in (play money).
- Checkers rule switches: must jump, flying kings, men jump back, take most (all off by default).

Scores and settings save to this browser only (localStorage).

## Run

```
npm install
npm run dev      # http://localhost:25753 (also on LAN; ngrok hosts allowed)
npm run build    # output: dist/
```

## Docker

```
docker build -t easygames .
docker run -p 8080:8080 easygames   # http://localhost:8080
docker run -e PORT=9000 -p 9000:9000 easygames   # other port
docker run -e VITE_AUTHOR=yourname -p 8080:8080 easygames   # footer name
docker run -e VITE_BUGHUNT_NAME="My name" -p 8080:8080 easygames   # Bug hunt game name
```

`PORT` = listen port (default `8080`, must be ≥ 1024). Runs as non-root (OpenShift ready).
`VITE_AUTHOR`, `VITE_BUGHUNT_NAME` are read at container start.

## Config

Copy `.env.example` to `.env`.

- `VITE_AUTHOR` = footer name (default `yonka`).
- `VITE_BUGHUNT_NAME` = shown name of the Bug hunt game (default `Bug hunt`).

## Stack

Vite, React 19, Tailwind v4, Motion, Phosphor icons, Geist font.

## Add a game

1. Create `src/games/MyGame.jsx` (default export).
2. Add an entry in `src/games/registry.js` (`group` = put it in a home box: `board`, `cards` or `casino`).
3. Call `useGame().report(score)` when a run ends, or `useGame().ended()` if there is no score.
