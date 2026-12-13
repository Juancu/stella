# Stella

`index.html` is the game. The other pages are labs. Keep them separate until a look or a rule is decided.

Assume a request is about the game unless it names a lab.

## Pages

- **index.html** — the game a player opens. Crew, dice, energy, ore, the belt.
- **guide.html** — the map, directions, and screen areas, written so a redesign prompt can name them. Not part of the game.
- **animation.html** — one crew sprite. Drag, body tilt, blink, helmet glass.
- **asteroid.html** — one rock. Shape, craters, crystals, light.
- **field.html** — a grid of rocks. Mineral colors, pairs, contrast, cell size.

## Where a change goes

Player actions and game rules live in `js/main.js`, except belt placement, which lives in `js/belt.js`. The belt grid is `js/hex.js`. The rock the game draws is `js/asteroid.js`. The helmet glass is `js/head-sphere.js`. The game screen’s layout is `index.html` and `css/style.css`.

## Where to look

- **`js/belt.js`** — asteroids: where they spawn, how far apart, their level and deck. A warning or enemy hex is taken, so rocks skip it. Other satellite kinds register on `BELT_PLACERS`. Hire satellites are not spawned.
- **`js/enemies.js`** — raider warnings, single HP bar with 25/50/75 markings, stun/flee, and the end-of-round shot.
- **`js/weapons.js`** — the six-slot weapon ring, ammo, casings, attack math, and crafting.
- **`js/casings.json`** — editable casing repository (Zapper / Bomber / Piercer). Shops and craft read this file.
- **`js/ship-models.js`** — raider and missile meshes/icons from the asteroid-raiders and missile-bay labs.
- **`js/catalog.js`** — crew, relics, the asteroid deck, and the shop tables from the design sheets. `shopColumns` and `rollShopRarity` turn an Amenity or CPU level into the open columns and a card.
- **`js/main.js`** — Dig, Extract, crew, dice, the end-of-round shop, drawing, and input. The shop is the `#shop` panel over the map. Crew cards sit under the map. Dice, stores, cargo, and the weapon ring sit in the right panel. The ring is at the bottom. A dragged die highlights its open wedge, and dropping it anywhere in that wedge fills the slot. Crafting opens over the map and closes from its Close button. The deck and energy float on the left of the hand, and the discard floats on the right. A pile opens a map-sized panel of its cards. While that panel is open, only the deck and discard buttons respond. Fly on stays with the dice. `DEBUG` at the top makes a deploy free and draws a card. The hand is a short strip under the map. Crew cards use the space-card frame (231×322, cost badge 48, banner 56, toughness shield 60, art 36% tall, ability text 20). Name and picture stay above the bottom edge; the effect and dig rise into view when the card is highlighted. Cards fan and deploy when pulled up. The hand holds at most 7 cards. A drawn card moves from the deck into the first place and the others shift right. The line follows the pointer the whole time, white on a legal hex and orange-red otherwise, and those hexes stay lit. The crew sprite then travels to the hex. After a second on a crew, a tooltip sits beside the sprite with its name, ability, and digging power in the pixel font. After a second on an asteroid, the tooltip sits beside the rock with its composition, or UNKNOWN, and how much of its deck has been dug.
- **`js/hex.js`** — the grid.
- **`js/asteroid.js`** — the rock mesh and mineral colors.
- **`js/head-sphere.js`** — the helmet glass.
- **`js/nebula.js`** — the scrolling nebula behind the belt, using `nebula-settings.json`. The stars stay in `js/main.js`, using the 12 styles in `pixel-stars.json`. Three cylindrical hex layers sit behind the clouds, facing the screen as square pixels: 1px at 72% opacity, 2px at 81%, 3px at 67.5%, grid 1.4, smaller layers scrolling faster. `STAR_DEBUG` shows the color slider.

Dig, crew, and the store stay in `js/main.js` until a change touches them. Then that system moves to its own file and this list is updated.

Sprite motion stays in `animation.html` and `img/` while it is still being tried. When a pose or helmet preset is settled, copy those numbers into the sprite constants in `js/main.js` (`BODY_*`, `HELMET`, image paths).

A single rock stays in `asteroid.html` while it is still being tried. When the look is settled, copy the numbers into `FIELD_PARAMS` in `js/asteroid.js`.

Colors and the field grid stay in `field.html` while they are still being tried. Bring a palette into the game only when it is a rule.

## Leave these alone

`index.html` loads `js/game.js`. That file is a built bundle of Three.js plus `js/main.js` and the modules it imports. `animation.html` loads `js/head-sphere.bundle.js`, built from `js/head-sphere.js`. Edit the source. Do not patch the bundles by hand.

The labs keep their own copies of the rock builder and the sprite. A slider there does not change the game. Do not fold a lab into `index.html` while the look is still moving.

There is no build script in the repo. After a source change that should show up in the game, `js/game.js` has to be rebuilt before `index.html` will show it. The same is true for `js/head-sphere.bundle.js` and `animation.html`.

## Ahead

Animations, sprites, templates, and game rules grow in the labs and in the file listed under “Where to look”. A lab result enters the game when it is decided: numbers into the module the game already imports, then a rebuild of the bundle that page loads.

## Working rule

Change the page the task is about. A sprite experiment stays on `animation.html`. Belt placement stays in `js/belt.js`. Dig, crew, dice, and the store stay in `js/main.js` until that system is given its own file. Do not retune rocks, sprites, and rules in the same pass unless the task asks for all of them.

## Review

Implement the change and rebuild `js/game.js` when the game should show it. The user plays the game and asks for the next change. Do not start a preview server, open the game, or study screenshots to check the result.
