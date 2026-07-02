# Doom Plagian wkwk

A complete 1993-style raycasting FPS (Wolfenstein/Doom-era) in pure HTML5 Canvas +
vanilla JavaScript. No engine, no build step, no external assets — every texture,
sprite, and sound is generated procedurally in code.

## Run it

Open `index.html` in any modern browser (double-click works; no server needed).
Click the canvas to lock the mouse pointer and play.

## Controls

| Key | Action |
| --- | --- |
| WASD | move / strafe |
| Mouse | look, left button fires |
| Shift | run |
| E / Space | use — open doors, push secret walls |
| 1–5 / wheel | switch weapon |
| M / Tab | toggle minimap |
| Esc | pause |

## The game

Fight from the tech base of an orbital foundry down into the hell-warrens beneath
it. Find the **blue → red → yellow** keycards, uncover the **3 secret push-walls**,
survive the lava, and destroy **the Furnace King** (3-phase boss) to unseal the
exit. The end screen tallies kills %, secrets %, and time.

**Arsenal:** Breaker Bar (melee) · Vex-9 Sidearm (bullets) · Stinger Repeater
(cells) · Drumfire Scattergun (shells) · Cyclops Launcher (rockets — mind the
splash at close range).

**Bestiary:** Rustshade (shambler) · Optic Watcher (flying bolt-drone) · Gnasher
(fast flesh-hound) · Ashcaller (fireball cultist) · Bulwark (armored burst-gunner)
· the Furnace King.

## Code layout (`js/`)

| Module | Contents |
| --- | --- |
| `util.js` | global namespace, seeded RNG, pixel/color helpers |
| `textures.js` | procedural wall/floor textures (tech + hell sets), skybox |
| `sprites.js` | procedural pixel-art: enemies, pickups, first-person weapons, HUD face |
| `audio.js` | Web Audio synthesis — all sfx + per-zone ambient loops |
| `map.js` | the level (19 rooms, carve/place ops), doors, push-walls, use action |
| `player.js` | input, sliding collision, head-bob, health/armor, pickups |
| `weapons.js` | weapon state machine, hitscan/projectiles, explosions |
| `enemies.js` | AI state machine (idle→alert→chase→attack→pain→dead), boss phases |
| `renderer.js` | DDA raycaster, sliding doors, floor/ceiling casting, sky, z-buffered sprites, adaptive resolution |
| `hud.js` | status bar + face, minimap, boss bar, menus, intermission |
| `main.js` | game states and the frame loop |

Key algorithms are commented in place: DDA raycasting and door mid-plane
intersection in `renderer.js`, sprite depth sorting in the same file, and the AI
state machine at the top of `enemies.js`.
