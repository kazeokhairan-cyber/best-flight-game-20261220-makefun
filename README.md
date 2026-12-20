# Dawnwing Archipelago

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/kazeokhairan-cyber/best-flight-game-20261220-makefun/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/kazeokhairan-cyber/best-flight-game-20261220-makefun/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

A sunrise ring-run flight game for the browser. Pilot the Dawnwing, a
cream-and-coral propeller plane, over a painted island chain at dawn:
thread every glowing target ring in sequence, mind your throttle, fuel
and stall margin, then grease the landing on the home runway at
Dawnpost Field.

## Play

Open `game/index.html` through any static file server (ES modules need
http, not `file://`), e.g. `npx serve game` or `python3 -m http.server -d game`.

- **W / S** — throttle up / down
- **↑ / ↓** — pitch · **← / →** or **A / D** — bank (banked flight turns)
- **Mouse** — point where you want the nose to go
- **Shift** — boost (drinks fuel) · **Space** — air brake
- **F** or **click** — drop a parachute supply crate onto the red lantern pads (+400, bullseye +600)
- **C** — chase / cockpit camera
- **P** pause · **R** restart · **M** mute · **T** title

Three sorties: Dawn Run (8 wide rings), Island Chain (12 rings), and
Ember Squall (14 tight rings in gusting crosswind at dusk). Centred ring
passes build a combo and bullseyes; flying too slowly stalls the wing;
boosting everywhere empties the tank and turns you into a glider. The
sortie only counts once you land — slowly, gently, after the last ring.
Thread the rings, then **drop supply crates** on the lantern-lit island pads beside the route — the crate keeps your velocity, drifts with the gust, and scores by distance from the pad centre. Ride the cyan **thermal columns** beside some rings for free lift, grab
the **golden stars** strung between rings (+150 each), clip a ring edge
for a **near-miss bonus**, and heed the gust warnings on windy sorties.

Everything is original vector art and procedural WebAudio (engine,
slipstream, chimes) drawn and synthesised in code: no images, no audio
files, no libraries, no network.

## Layout

- `game/index.html` + `game/style.css` — page shell
- `game/src/courses.js` — course definitions, seeded archipelago, terrain
- `game/src/world.js` — chase-camera projection, sky/sea/islands/rings/runway
- `game/src/plane.js` — the Dawnwing aircraft and contrail
- `game/src/hud.js` — lit instruments, compass, minimap, title/win/loss
- `game/src/audio.js` — procedural engine, wind and chimes
- `game/src/main.js` — flight model, input, screen flow
- `main.ts` — make.fun hand-in: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`

## License

MIT — see [LICENSE](LICENSE).
