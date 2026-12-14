# Changelog

## [v2.11.1] : 2026-12-14

- Bug hunt: "From level 1" removed; Reset checkpoint does it (bigger tap area).
- Parkour: a first run no longer pops a fake "new best"; the home tile shows the best saved on leaving mid-run.
- Surfer / Parkour: speed and crosshair hidden off a run (they sat under the panels on phones).
- Jumper: Space on a focused Run button starts; the home demo no longer crashes now and then.

## [v2.11.0] : 2026-12-13

- Surfer and Parkour: best distance saved (Surfer at the fall or End run, Parkour live as you go). Shown on the game page and the home tile.
- Parkour: no checkpoint kept between visits; every visit is a fresh course (an old saved checkpoint is deleted).
- Bug hunt: the Reset checkpoint link is red.

## [v2.10.0] : 2026-12-13

- New games: Surfer and Parkour, first-person surf ramps and KZ jumps (bunny hop, air strafe). Endless, no records. Surfer's course bends; Parkour's pads are checkpoints with arrows, kept between visits (Reset checkpoint).
- New game: Jumper, an endless 2D parkour runner (jump, double jump, slide), a new biome every 150 m.
- Bug hunt: jump + bunny hop, full screen (85% of the screen, smaller touch controls), camera motion on/off, death fall. Maze: keys open the gate, Continue from the saved level, Reset checkpoint. Survival is now Arena, scored by the top wave (old kill scores dropped).
- Home: live Jumper, Surfer and Parkour tiles, new hero text. Dark theme only. No touch hints.

## [v2.9.0] : 2026-12-10

- Bug hunt Maze: endless levels, each bigger and harder (more bugs, faster, harder bites), with halls and pillars. Score = levels cleared; old Maze best times are dropped.
- Bug hunt: flat view instead of a blank screen when 3D is lost. Home tile view less stretched.
- Home: Claude run tile plays the game live in the background.
- Chess, Checkers, 2048: pieces slide (longer moves take longer) instead of jumping.
- Math sprint: level can be changed after a run. A 0 result no longer counts as a play. Phone pages no longer scroll sideways on a finish burst.

## [v2.8.0] : 2026-12-10

- Home: Bug hunt tile shows the game live in 3D. Claude run moved right under it.
- Bug hunt: End run button in the pause panel (survival keeps the kills). Skull icon.

## [v2.7.0] : 2026-12-10

----------- ENV CHANGES -------------
- `VITE_BUGHUNT_NAME` (new, optional): shown name of the Bug hunt game. Empty = `Bug hunt`. Build-time `.env` or Docker runtime.
---------------------------------------

- New game: Bug hunt, a first-person 3D shooter. Survival (score = kills) or Maze (score = time to the gate).
- Mouse look, keys, touch controls. Flat view when WebGL is missing.
- Home: Bug hunt tile right under Type race, live 3D demo in the hero.

## [v2.6.1] : 2026-12-01

- Backgammon: checkers now slide and lift (they used to jump), dice tumble when rolled.

## [v2.6.0] : 2026-11-30

- Board: Backgammon vs the PC (Easy / Normal / Hard). Standard rules, single game, no doubling cube. Score = fewest turns to win.
- Home: Board box is now 2×2 wide tiles.

## [v2.5.1] : 2026-11-27

- Snake: slower. Start step 130 → 175ms, top speed 60 → 95ms.

## [v2.5.0] : 2026-11-24

- Cards: Hold'em vs 3 PCs (score = hands won), Solitaire (Draw 1 / Draw 3), FreeCell (score = time). Click or drag cards, unlimited undo.
- Casino and Blackjack: bigger bets 50 / 100 / All in.
- Checkers: rule switches in a Rules dropdown (Must jump, Flying kings, Men jump back, Take most). All off by default, so jumps are now optional.

## [v2.4.1] : 2026-11-24

- Repo: `.claude/` is tracked now (project command `sync-from-ext-vp`).

## [v2.4.0] : 2026-11-22

- New "Board" box, you vs the PC (Easy / Normal / Hard): Chess, Checkers, Four in a row. Score = fewest moves to win, per level.
- New "Cards" box: Blackjack (play money), Higher or lower, Crazy Eights and Yaniv vs the PC.
- Home: live demos for Chess and Blackjack.
- Fix: a button could stop taking clicks after a quick view change (seen under reduced motion).

## [v2.3.0] : 2026-11-02

- Minesweeper: keyboard play. Arrows move, Enter/Space open, F flags, Home/End jump.

## [v2.2.0] : 2026-11-02

- Casino split into 4 standalone games: Slots, Roulette, Levels, Pinpoint (own page, own best).
- Home: the 4 games sit in a "Casino" group box. Claude run tile is full width.
- Old Casino scores carry over; old `#/g/casino` links open Slots.

## [v2.1.0] : 2026-11-02

----------- ENV CHANGES -------------
- `VITE_AUTHOR` (changed): Docker image now reads it at container start (`docker run -e VITE_AUTHOR=...`). Build-time `.env` still works.
---------------------------------------

- Runtime config: Docker env is applied at container start via `/config.js` (no rebuild).

## [v2.0.0] : 2026-11-01

----------- ENV CHANGES -------------
- `PORT` (new, Docker runtime): listen port. Default `8080`, must be ≥ 1024.
---------------------------------------

- BREAKING: container port 80 → 8080. Point Services/Routes at `8080`.
- Docker image runs as non-root (OpenShift ready; fixes `client_temp` permission denied).
- Listen port set by `PORT` env.

## [v1.0.1] : 2026-10-31

- Type race: caret no longer jumps back to the line start after the first word.

## [v1.0.0] : 2026-10-31

- First stable release.

## [v0.5.0] : 2026-10-31

- Docker image (nginx serving the built site).
- Tag push builds the image → GitHub release + S3 zip.

## [v0.4.0] : 2026-10-31

- Site version shown in the footer.

## [v0.3.0] : 2026-10-31

- Smoother animations: play ↔ result swaps ease their height, burst lands with the result panel.
- Type race: gliding caret, faster typing (no lag), restart cross-fade, no focus-hint flash.
- Aim trainer: miss marker, hit fades finish, no console errors.
- Math sprint: wrong answer shakes and clears; difficulty locked mid-run; steady number row.
- Reduced motion: everything static now (fades too).
- Keyboard: Chimp and Sequence playable, Type race Tab no longer traps, hero tabs use arrows.
- Enter starts a new game in 2048 and Minesweeper.
- Word guess: streak counts Daily only.
- Fixed: Reset button hidden with some scores, corrupt storage breaking saves, 2048 moving under its overlay, Minesweeper flag mode first click, bad links opening a game.
- Back to home keeps your scroll spot.
- Better contrast (typing words, roulette numbers).
- Dev server allows ngrok hosts.

## [v0.2.0] : 2026-10-30

- New game: Claude run (offline-dino style runner, cacti and flying bugs).
- Casino: Pinpoint mode (find the number on a 0–100 line).
- Casino: 200 starting credits with a hand-over animation.
- Casino: bigger bets make big wins likelier; bets above balance disabled.
- Fixed: casino reels and result panels not animating.
- Home preview of Claude run uses the real game art.

## [v0.1.0] : 2026-10-29

----------- ENV CHANGES -------------
- `VITE_AUTHOR` (new): footer name "by …". Default `yonka`.
---------------------------------------

- 13 browser games: type race, math sprint, reaction, aim trainer, number memory, sequence, word guess, snake, minesweeper, chimp test, memory pairs, 2048, casino.
- Casino: slots, roulette, levels. Play money.
- Home hero showcase with live demos per game.
- Smooth animations in all games, finish burst on run end.
- Aim trainer precision stat.
- Type race: Tab, Esc or Ctrl+R restarts.
- Scores saved in the browser only.
- Site icon.
