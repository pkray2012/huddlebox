# Jetstorm

A 4-player jetpack party shooter for the living-room TV. Everyone plays on one shared screen, and each player's phone becomes the controller: scan a QR code, type your name, and you're in. No app to install, no gamepads to buy.

![Gameplay](docs/gameplay.png)

## How to play

- **Join:** Scan the QR code on the TV with your phone (same Wi-Fi), enter a name, turn the phone sideways.
- **Left thumb:** Run left and right. Push up to fire the jetpack. Fuel refills when you land. Hold down to drop through a platform.
- **Right thumb:** Aim. Push it far to shoot.
- **Grenade / Swap buttons:** Throw a grenade where you aim, or switch between your blaster and a picked-up gun.
- **Pickups:** `SG` shotgun, `RG` railgun, `GR` grenades, `+` health.
- **Winning:** First to 10 kills, or the most kills after 3 minutes. Your phone buzzes when you're hit.

| TV lobby | Phone controller |
| --- | --- |
| ![Lobby](docs/lobby.png) | ![Controller](docs/controller.png) |

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer, and the computer and phones on the same Wi-Fi.

```bash
npm install
npm start
```

The terminal prints two addresses:

```
TV screen:   http://192.168.1.20:8080/
Phones join: http://192.168.1.20:8080/play
```

1. Open the **TV screen** address on the big screen: a laptop connected over HDMI, or the TV's own browser.
2. Scan the QR code with up to 4 phones.
3. Move around to warm up, then press **Start match** on any phone (or Enter / OK on the TV).

The lobby shows each phone's round-trip lag in milliseconds. Green (under 60 ms) feels instant.

Options:

- `http://…:8080/?low` renders at 720p for slower TVs.
- `PORT=9000 npm start` uses another port.
- `PUBLIC_HOST=my-pc.local npm start` puts a different address in the QR code if the detected one is wrong.
- On a laptop the controller page also works with the keyboard: WASD to move and fly, arrow keys to aim and fire, Q to swap, E for a grenade.

## How it works

```
 Phone (browser)            Local server (Node)               TV (browser)
 ┌──────────────┐  inputs  ┌───────────────────┐  inputs    ┌──────────────────┐
 │ twin sticks  │ ───────► │ serves the pages  │ ─────────► │ game simulation  │
 │ + buttons    │ ◄─────── │ relays WebSocket  │ ◄───────── │ + rendering      │
 └──────────────┘  status, │ messages, assigns │  status,   │ (source of truth)│
   x4              buzz    │ player slots      │  hits      └──────────────────┘
                           └───────────────────┘
```

- **The TV is the referee.** All physics, hits and scoring run in the TV page at a fixed 60 steps a second. Phones only send stick positions and button states about 30 times a second, so nobody can cheat and phones stay simple.
- **The server is tiny.** It serves the pages, makes the QR code, gives each phone a slot (and the same slot back if it reconnects), and forwards messages. It has no game logic.
- **Light on hardware.** Plain Canvas 2D with no engine or images. The arena is drawn once to an off-screen canvas, the neon glow uses cached sprites and additive blending instead of `shadowBlur`, and particles are capped. Sound effects are synthesized, so there are no audio files.

### Project layout

```
server/index.js              Local server: static files, QR code, WebSocket relay
public/config.js             Game name
public/hub/hub.js            Reusable TV-side hub: players, colors, lag meter, messaging
public/controller/           Phone controller page (works for any hub game)
public/tv/                   TV page: lobby, match flow, HUD
public/games/jetpack/
  game.js                    Simulation: movement, jetpack, weapons, grenades, pickups
  map.js                     Arena layout, spawn points, pickup spots
  render.js                  Neon renderer and effects
  sound.js                   Synthesized sound effects
```

The hub, the controller and the server don't know anything about jetpacks, so later games can plug into the same lobby and phone controller.

### Tuning

Weapon stats, jetpack strength, fuel and match length are constants at the top of `public/games/jetpack/game.js`. The arena is a list of rectangles in `public/games/jetpack/map.js`.

## Roadmap

- [x] Lag test: phones join by QR, live lag shown per player
- [x] Playable core: jetpack, 3 guns, grenades, pickups, respawn, scoring, rematch
- [ ] Play-test with 4 real phones and tune the feel
- [ ] Original character art and a second arena
- [ ] Android TV app (WebView with the server built in, no laptop needed)
- [ ] Google Play release
- [ ] Samsung and LG TVs (needs a small cloud relay)

## License

All rights reserved for now.
