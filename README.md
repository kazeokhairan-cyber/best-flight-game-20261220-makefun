# Dawnwing Archipelago

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/kazeokhairan-cyber/best-flight-game-20261220-makefun/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/kazeokhairan-cyber/best-flight-game-20261220-makefun/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

A sunrise ring-run flight game for the browser. Pilot the Dawnwing, a
cream-and-coral propeller plane, over a painted island chain at dawn:
thread eight glowing target rings in sequence, drop parachute supply
crates on the lantern pads, ride the thermals, mind your fuel and stall
margin, then grease the landing on the home runway at Dawnpost Field.

## Play

Open `game/index.html` through any static file server (ES modules need
http, not `file://`), e.g. `npx serve game` or `python3 -m http.server -d game`.

- **W / S** — throttle up / down
- **↑ / ↓** — pitch · **← / →** or **A / D** — bank (banked flight turns)
- **Mouse** — point where you want the nose to go
- **Shift** — boost, charged by centre ring passes and gold stars
- **Space** — air brake
- **F** or **click** — drop a parachute supply crate (+600 bullseye,
  +400 on the pad, +150 near); the crate keeps your throw and drifts
  with the gust wind, so aim upwind
- **C** — chase / cockpit camera
- **P** pause · **R** restart · **M** mute · **T** title · **1/2/3** course

Three sorties over the same archipelago: Dawn Run (wide rings, calm
air), Island Chain (tighter rings, freshening breeze) and Ember Squall
(dusk, narrow rings, gust fronts shoving you sideways, double score).
Centre passes build a combo; near misses pay a small bonus and leave
the ring live. Flying too slowly stalls the wing — nose down, throttle
up. Boosting everywhere empties the tank and turns you into a glider.
The sortie only counts once you land: slowly, gently, wings level,
after the last ring. The landing is graded S/A/B/C and the victory
screen breaks the score down ring by ring, star by star, crate by crate.

## Structure

- `game/src/courses.js` — the three sorties and the seeded archipelago
- `game/src/scene.js` — perspective painter: terrain, rings, plane, cockpit
- `game/src/hud.js` — mission panel, compass, minimap, gauges, screens
- `game/src/audio.js` — synthesised engine, wind and chimes (WebAudio)
- `game/src/main.js` — flight model, mission logic, input
- `main.ts` — hand-in program: copies `game/` + `screenshots/` out and
  writes `dossier.json` with the vendored make.fun library
