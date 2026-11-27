[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Rank](https://make.fun/badge/best-flight-game-20261126-0057/kuroro0125/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![Reward](https://make.fun/badge/best-flight-game-20261126-0057/kuroro0125/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

# SKYWARD RINGS — a flight game

Thread the rings. Mind the fuel. Bring her home.

A complete, original browser flight game for the make.fun **Best flight game** bounty ($500, top 50 share). It runs offline from static files in a desktop browser — no network, no build step, no libraries.

## How to play

Open `game/index.html` (or serve `game/` with any static server) and press **TAKE OFF**.

- **Arrows / drag** — turn and pitch
- **Shift / Ctrl** (or mouse wheel) — throttle up / down
- **C** — chase view / cockpit view
- **P** — pause · **R** — restart · **M** — mute

Fly through every ring on the course. Each ring pays **+100 points** and **+12 fuel**; throttle discipline decides whether you make it to the end. On the Sunset Landing mission, put the plane down gently on the runway strip — low, slow and level — for a **+500 landing bonus**.

## Missions

1. **RING RUN** — Sunrise Valley, 8 rings, learn the sky.
2. **CANYON DASH** — 10 low rings through the gorge, faster and tighter.
3. **SUNSET LANDING** — 4 rings, then land on the strip before dark.

## What is inside

- Pseudo-3D chase view over seeded ridge-and-noise terrain (deterministic per mission, so every flight is the same world)
- Plane-crossing ring detection — a near-miss beside a ring never counts, and a fast fly-through can never skip the check
- HUD with airspeed, altitude AGL, heading, vertical speed, compass, throttle and fuel
- Cockpit view with a lit instrument panel (artificial horizon, airspeed and altitude dials)
- Fuel and time bonuses, crash and landing states, restart
- Synthesised WebAudio: engine hum, wind, ring chimes, landing fanfare
- Deterministic preview scenes: `game/index.html?scene=cover|rings|runway|cockpit`

## Layout

```
main.ts            hand-in program (Node 22, stdlib only)
vendor/            make.fun dossier library (kit copy, unchanged)
game/
  index.html       page shell
  css/style.css    HUD, menus, touch controls
  js/main.js       bootstrap + touch controls
  js/game.js       states, input, scoring, fixed-step loop
  js/flight.js     aircraft + flight model + HUD math
  js/terrain.js    seeded ridge/noise heightfield + projection
  js/course.js     missions, rings, runway, crossing test
  js/render.js     sky, ridges, rings, runway, aircraft, cockpit panel
  js/hud.js        DOM instruments
  js/audio.js      WebAudio synth
  js/rng.js        seeded random stream
screenshots/      4 real renders of the game
```

## Build / verify

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
