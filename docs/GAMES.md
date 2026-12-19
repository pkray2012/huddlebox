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
  card.svg (or .png)           menu art, 16:10 (for example 640x400)
```

Use relative paths for a game's own files, and absolute paths for the SDK: `/sdk/tv.js` and `/sdk/phone.js`.

## game.json

```json
{
  "id": "jetpack",
  "title": "Jetstorm",
  "tagline": "Neon jetpack battles. First to 10 takeouts wins.",
  "minPlayers": 1,
  "maxPlayers": 8,
  "color": "#39f0ff",
  "card": "card.svg",
  "tv": "tv.html",
  "phone": "phone.html",
  "orientation": "landscape"
}
```

- `id` must match the folder name.
- `minPlayers`: the menu won't start the game with fewer players.
- `color`: the card's highlight color.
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

There is no `start/update/render` contract. A game's TV page runs its own loop (`requestAnimationFrame`) and draws however it likes (Canvas 2D is recommended for low-end TVs). Slot numbers are 0 to 7 and stay the same when a phone reconnects.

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

Each game writes its own phone UI. There are no built-in layouts yet. Copy the sticks and buttons from `games/jetpack/phone.js` as a starting point. Messages sent before the controller loads are queued and delivered once `phone.connect()` runs.

## Ending a game

A game decides its own rounds and rematches. To go back to the menu, call `hub.exitToMenu()` on the TV, or let the host call `phone.exitToMenu()`. Jetstorm shows a "‹ Games" button to the host between matches. The remote's Back button (pressed twice) always works.

## Tips

- Keep messages small. Inputs at about 30 per second are fine.
- Test on a laptop with `npm start`. The TV app serves the same files.
