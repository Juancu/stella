# Stella

`index.html` is the game. Playtest pages and visual generators live under `labs/`. Keep labs separate until a look or a rule is decided.

Assume a request is about the game unless it names a lab.

## Layout

```
index.html          playable game entry
css/ style.css      game screen layout
js/                 game sources + built bundles
img/ fonts/ sound/  runtime assets
vendor/             Three.js and noise
pebbles.json        dig pebble shapes (from the pebble lab)
pixel-stars.json    star styles (from the pixel-star lab)
nebula-settings.json nebula look (from the nebula lab)
labs/               playtest pages and visual generators (not the game)
```

## Pages

- **index.html** — the game a player opens. Crew, dice, energy, ore, the belt.
- **labs/animation.html** — one crew sprite. Drag, body tilt, blink, helmet glass.
- **labs/asteroid.html** — one rock. Shape, craters, crystals, light.
- **labs/field.html** — a grid of rocks. Mineral colors, pairs, contrast, cell size.
- **labs/asteroid-raiders.html** — raider ship models for combat visuals.
- **labs/missile-bay.html** — missile / casing models for the weapon ring.
- **labs/nebula-generator-animated.html** — nebula settings / shader export.
- **labs/pebble_generator.html** — dig pebble shapes → `pebbles.json`.
- **labs/pixel-stars.html** — star style collection → `pixel-stars.json`.

Lab HTML paths are relative to `labs/` (`../js/`, `../img/`, `../vendor/`). Exported JSON that the game loads stays at the repo root.

## Where a change goes

Player actions and game rules wire through `js/main.js`. Domain modules own focused systems:

| File | Owns |
|------|------|
| `js/main.js` | Dig / extract flow, crew deploy, dice placement, camera, overlay draw, map crew HP hex badges, crew tooltip (incl. HP), hand input, boot, frame loop |
| `js/constants.js` | Shared UI constants (crew colors, sprite layout, pattern labels, pip faces) |
| `js/belt.js` | Asteroid spawn placement, spacing, level / deck |
| `js/hex.js` | Hex grid math |
| `js/asteroid.js` | Rock mesh and mineral colors |
| `js/head-sphere.js` | Helmet glass |
| `js/catalog.js` | Crew, relics, asteroid deck, shop tables |
| `js/enemies.js` | Raider warnings, HP markings, stun / flee, end-of-round shot math |
| `js/raiders.js` | Raider meshes, arrival spiral, opacity on the belt |
| `js/weapons.js` | Weapon ring, ammo, casings, attack math, crafting helpers |
| `js/casings.json` | Editable casing repository (Zapper / Bomber / Piercer) |
| `js/ship-models.js` | Raider and missile meshes / icons from the labs |
| `js/shop.js` | End-of-round Astrium shop stock / buy / retire |
| `js/dice.js` | Die faces and crew activation patterns |
| `js/stars.js` | Pixel-star field (styles from `pixel-stars.json`) |
| `js/nebula.js` | Scrolling nebula (`nebula-settings.json`) |
| `js/pebbles.js` | Dig-reward pebble burst (`pebbles.json`) |

The shop is the `#shop` panel over the map. Crew cards sit under the map. Dice, stores, cargo, and the weapon ring sit in the right panel. Dig, crew deploy, and the store UI still wire through `js/main.js` until a change pulls more of that surface into its own file.

`DEBUG` in `js/constants.js` makes a deploy free and draws a card.

Sprite motion stays in `labs/animation.html` and `img/` while it is still being tried. When a pose or helmet preset is settled, copy those numbers into the sprite constants in `js/constants.js` (`BODY_*`, `HELMET`, image paths).

A single rock stays in `labs/asteroid.html` while it is still being tried. When the look is settled, copy the numbers into `FIELD_PARAMS` in `js/asteroid.js`.

Colors and the field grid stay in `labs/field.html` while they are still being tried. Bring a palette into the game only when it is a rule.

## Leave these alone

`index.html` loads `js/game.js`. That file is a built bundle of Three.js plus `js/main.js` and the modules it imports. `labs/animation.html` loads `js/head-sphere.bundle.js`, built from `js/head-sphere.js`. Edit the source. Do not patch the bundles by hand.

The labs keep their own copies of the rock builder and the sprite. A slider there does not change the game. Do not fold a lab into `index.html` while the look is still moving.

## Rebuild

After a source change that should show up in the game, rebuild the bundle:

```bash
npx esbuild js/main.js --bundle --outfile=js/game.js --format=iife --alias:three=./vendor/three/build/three.module.js
```

The same is true for `js/head-sphere.bundle.js` and `labs/animation.html` when the helmet source changes.

## Ahead

Animations, sprites, templates, and game rules grow in the labs and in the file listed under “Where a change goes”. A lab result enters the game when it is decided: numbers into the module the game already imports, then a rebuild of the bundle that page loads.

## Working rule

Change the page the task is about. A sprite experiment stays on `labs/animation.html`. Belt placement stays in `js/belt.js`. Dig, crew, dice placement, and the store UI stay wired from `js/main.js` until that surface moves. Do not retune rocks, sprites, and rules in the same pass unless the task asks for all of them.

## Review

Implement the change and rebuild `js/game.js` when the game should show it. The user plays the game and asks for the next change. Do not start a preview server, open the game, or study screenshots to check the result.
