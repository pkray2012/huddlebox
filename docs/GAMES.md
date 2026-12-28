# Adding a game to the hub

Every game is one folder under `public/games/<id>/`. To add a game, add a folder and put its id in `public/games/index.json`. The hub, the server and the Android TV app never need to change.

The hub owns the room. It handles QR joining, names, colors (one per slot), the host, reconnects and lag. A game only sees players, their messages and a way to reply. Players stay joined between games.

## Files

```
public/games/index.json        ["jetpack", "yourgame"]   menu order
public/games/<id>/
  game.json                    manifest (below)
  tv.html  + its scripts       the TV screen, loaded full screen in an iframe
  phone.html + its scripts     the phone controller, loaded full screen in an iframe
  thumb.jpg                    menu card art, 480x300 (also shown on phones)
  cover.jpg                    large art for the TV menu banner, 1280x800
```

Use relative paths for a game's own files, and absolute paths for the SDK: `/sdk/tv.js` and `/sdk/phone.js`.

## game.json

```json
{
  "id": "jetpack",
  "title": "Jetstorm",
  "tagline": "Jetpack battles across five wild arenas. First to 10 takeouts wins.",
  "minPlayers": 1,
  "maxPlayers": 8,
  "color": "#39f0ff",
  "card": "thumb.jpg",
  "cover": "cover.jpg",
  "tv": "tv.html",
  "phone": "phone.html",
  "orientation": "landscape"
}
```

- `id` must match the folder name.
- `minPlayers`: the menu won't start the game with fewer players.
- `color`: the card's highlight color.
- `card` and `cover`: menu art. Without `cover`, the banner uses `card`.
- `orientation`: `landscape`, `portrait` or `any`. Phones try to lock to it (Android); also show a "turn your phone" hint yourself.
- `tv` and `phone` default to `tv.html` and `phone.html`.

## TV side: `/sdk/tv.js`

```js
import { Hub } from '/sdk/tv.js';
const hub = new Hub();

hub.on('join',   (p) => {});           // p = { slot, name, color, lag, connected }
hub.on('rejoin', (p) => {});           // same slot came back after dropping
hub.on('lost',   (p) => {});           // phone dropped; the hub frees the slot after 30 s
hub.on('leave',  (p, reason) => {});   // 'quit' | 'idle' | 'timeout'
hub.on('lag',    (p) => {});           // p.lag in ms
hub.on('input',  (slot, msg) => {});   // phone sent { t: 'in', ... }
hub.on('roll',   (slot, msg) => {});   // phone sent { t: 'roll', ... } (any type works)
hub.connect();                         // after adding handlers; players already in the room arrive as 'join'

hub.players          // Map slot -> player
hub.maxPlayers       // 8
hub.joinUrl          // address phones join at, if the game wants to show it
hub.send(slot, msg)  // to one phone; msg needs a string `t`
hub.broadcast(msg)   // to every phone
hub.kick(slot, reason)  // remove a player (they can rejoin from their phone)
hub.exitToMenu()     // close the game and show the games menu
```

There is no `start/update/render` contract. A game's TV page runs its own loop (`requestAnimationFrame`) and draws however it likes (the bundled games share a small 3D kit, below). Slot numbers are 0 to 7 and stay the same when a phone reconnects.

The TV remote works in the game page: arrow keys, and Enter for OK (also check `e.keyCode === 23`). The hub takes Back: pressing it twice returns to the menu. Sound can start without a key press in the Android app, but browsers still need one.

## Phone side: `/sdk/phone.js`

```js
import { Phone } from '/sdk/phone.js';
const phone = new Phone();

phone.on('me',  (me) => {});      // { slot, name, color, host }; fires again if host changes
phone.on('lag', (ms) => {});
phone.on('state', (msg) => {});   // the TV game sent { t: 'state', ... }
phone.connect();

phone.send({ t: 'in', x: 0.4 });  // to the TV game (arrives as hub.on('input') / hub.on('<t>'))
phone.leave();                    // leave the room
phone.exitToMenu();               // host only: back to the games menu
phone.motionReady                 // true when the page may read motion sensors
phone.useMotion();                // move to the hub's HTTPS address so it can
phone.on('motion-off', () => {}); // this server has no HTTPS: fall back to touch
```

### Motion sensors (gyro, tilt, shake)

Phone browsers only fire `deviceorientation` and `devicemotion` on secure (https) pages, and phones join over plain http. So the hub also serves HTTPS (port 8443, or the next free one) with a self-signed certificate the TV makes once. A game that needs motion checks `phone.motionReady` and, if it's false, shows a button that calls `phone.useMotion()`: the phone reloads on the HTTPS address, shows a one-time "connection isn't private" warning (Advanced, then Proceed), and rejoins in the same slot. iPhones also need `DeviceOrientationEvent.requestPermission()` from a tap. See `games/range/phone.js`.

Link `../kit/phone.css` for the shared look (buttons, header, overlays) and set `--g1`, `--g2` and `--hi` in the game's `phone.css` for its own background. `kit/phone.js` has the header, start overlay, thumb stick and dice. Messages sent before the controller loads are queued and delivered once `phone.connect()` runs.

## Graphics: `games/kit`

Everything is drawn in code, so there are no model or texture files to license. Third-party parts are three.js (MIT, `public/vendor`) and the Baloo 2 and Outfit fonts (SIL Open Font License, `public/fonts`), all served locally.

| File | What it gives you |
| --- | --- |
| `gfx.js` | `Stage` (renderer, camera, light), `Crowd` (many copies of a model in one draw call), `Fx` (particles and glows), name tags, painted textures |
| `cars.js`, `scenery.js`, `board.js` | Cars, skies, towers and palms, pawns and dice |
| `still.js` | A 3D backdrop rendered once, for games that draw on top of it |
| `hud.js`, `tv.css` | Player plates, countdowns, results |

A game keeps its rules in plain files that Node can test, and a `world.js` that draws the current state. Never let `world.js` change the game.

**Every TV.** Size everything in `vw`, so it looks the same on a 720p, 1080p or 4K screen of any size. Keep text 2.5vw from the sides and 1.4vw from top and bottom, because some TVs crop the edges. Some brands ship older browser software: give newer features such as `color-mix()` an `@supports not` fallback.

**Staying smooth.** The kit measures frame time and steps quality down by itself: shadows first, then glossy materials, and resolution last (900, then 720 lines, and 540 only under 25 frames a second), always with smooth edges, because blocky edges are what people notice on a big TV. If lowering the resolution doesn't help, it goes back up. The level is remembered in `localStorage` as `hub-gfx-quality`, from 0 (full, 1440 lines on 4K screens) to 7 (lightest). It never draws more lines than the screen has. On slow TVs the kit swaps `MeshStandardMaterial` for a matte one, so keep a reference to any texture you animate instead of reading it from `mesh.material`. Use `Crowd` for anything that repeats, reuse objects instead of creating them each frame, and avoid full-screen effects. The menu paints round corners and fades into its pictures once (`artOf` in `public/tv/shell.js`); rounding them in CSS freezes the Android TV emulator.

**Smooth transitions.** Players feel one long freeze more than a low frame rate.
- Animate only `opacity` and `transform`. Avoid `filter` on anything that moves or lies over the 3D picture: it is redone every frame. For a big word with a shadow, `Big` in `hud.js` stacks two copies.
- Give a panel the class `fades` (the lobby, results and side panels have it built in) and toggling `hidden` fades it both ways.
- The kit draws everything once, hidden things included, during the loading screen, so the first spark or name tag doesn't stutter. Create your effects in the `World` constructor so they are part of that.
- Never decode, paint or encode a picture on a button press. The menu prepares its pictures one at a time in the background (`queueArt` in `public/tv/shell.js`).

## Pre-drawn scenery

Most of a game's scene never moves, yet live 3D draws all of it again every frame. So most games show a picture instead, with soft shadows, clouds and materials no TV could draw live, and draw only what moves (pieces, cars, targets, sparks) in 3D on top. All art is still made in code:

- `tools/scenery/<game>/scene.js` builds the detailed model in three.js, `tools/scenery/export.cjs` saves it, and `render.py` draws it with Blender. `parts.js`, `clouds.js` and `blender.py` are shared. To redraw a picture:

  ```
  node tools/scenery/export.cjs chess /tmp/chess          # needs Playwright
  pip install bpy pillow
  python tools/scenery/chess/render.py /tmp/chess /tmp/board.png 2560 96
  python tools/scenery/webp.py /tmp/board.png public/games/chess/board.webp
  ```

  Add a small width and sample count (`640 8`) for a quick try.
- Pass `backdrop` to `Stage3D` and `await world.stage.ready` before `hub.connect()`. The camera must stay exactly where the picture was drawn from, so the game exports `CAMERA` and `SUN` and both sides use them. `stage.slide()` moves the picture a little, for a shake.
- Ludo's seats are white in its picture. `paintBoard()` gives them the players' colors through the `seat<n>.webp` masks.
- `Pawns` and `Die` take `sun`, and then cast a painted shadow in the picture's direction. `Casts` does it for chess pieces.
- Glows over a picture must use the `GLOW` blending.
- Something in the picture that a piece can stand behind needs an invisible stand-in (`snakeBlockers`).
- Jetstorm has one picture per arena (`jetpack/arenas/`), with the still platforms in it. Moving platforms are cut-outs (`<arena>-<n>.webp`) on cards. `buildArena()` adds only light, air effects and the stand-ins, `stage.show(picture)` swaps arenas, and the next one loads ahead. Export with `jetpack/<arena>`. A platform moved in `map.js` needs a new picture.
- Highway Rush and Drag Duel have a moving camera, so no single picture fits. They put drawn textures from `kit/art/` (building fronts, palms, crowd, skyline, asphalt) on simple shapes: `art(name)`, `Towers` and `Palms` in `kit/scenery.js`, with `await artReady()` before `hub.connect()`. `ONLY=palm0,crowd` before `racing/render.py` redraws just those.
- On slow TVs glossy materials turn matte. One with `userData.shine` (car paint) gets painted reflections instead.

Sixer Smash builds its stadium right in Blender, so it needs no export step, and it uses two pictures: the TV cuts from the low camera to the high one when the ball is hit. `World` zooms and pans inside a picture by moving the image (`transform`) and the 3D camera (`setViewOffset`) together. That works for zooming and panning, never for moving or turning the camera. Cameras and light are in `public/games/cricket/view.js`.

```
python tools/scenery/cricket/render.py pitch /tmp/pitch.png 2880 72
python tools/scenery/cricket/render.py field /tmp/field.png 3840 48
```

## Loading

The hub covers a starting game with a loading screen, on the TV and on every phone, and takes it away once the game has drawn a few frames after `hub.connect()`. So build the world before calling `connect()`. A game that shows nothing within two minutes is closed and the menu comes back with a message.

## Ending a game

A game decides its own rounds and rematches. To go back to the menu, call `hub.exitToMenu()` on the TV, or let the host call `phone.exitToMenu()`. Jetstorm shows a "‹ Games" button to the host between matches. The remote's Back button (pressed twice) always works.

## Tips

- Keep messages small. Inputs at about 30 per second are fine.
- Test on a laptop with `npm start`. The TV app serves the same files.
- Anything after `?` in the TV screen's address is passed on to the game, which is handy for test settings. Chess takes `?clock=300` for 5-minute clocks.
- `npm test` checks that every game folder has the files and settings it needs.
