# Jetstorm

A party jetpack shooter for up to 8 players for the living-room TV. Everyone plays on one shared screen, and each player's phone becomes the controller: scan a QR code, type your name, and you're in. No app to install, no gamepads to buy.

![Gameplay](docs/gameplay.png)

## How to play

- **Join:** Scan the QR code on the TV with your phone (same Wi-Fi), enter a name, turn the phone sideways. Up to 8 players.
- **iPhone:** Safari can't hide its bars on a web page, so for full screen tap Share, then Add to Home Screen, and open Jetstorm from there.
- **Left thumb:** Run left and right. Push up to fire the jetpack. Fuel refills when you land. Hold down to drop through a platform.
- **Right thumb:** Aim. Push it far to shoot.
- **Grenade / Swap buttons:** Throw a grenade where you aim, or switch between your blaster and a picked-up gun.
- **Weapon pickups:** shotgun, railgun, extra grenades.
- **Power-ups:** health, shield (soaks 50 damage for up to 10 seconds), speed boost, double damage and endless jetpack fuel (8 seconds each). Nothing lasts forever: pickups vanish after 12 seconds if nobody grabs them (their ring empties and they blink near the end), and everyone always has the default blaster: a picked-up gun lasts 15 seconds or until its ammo runs out, then you're back to the blaster.
- **Leaving:** tap ✕ on the phone. Everyone on the TV sees who joined, left or dropped out. A player whose phone disconnects has 30 seconds to come back with their score. Anyone who doesn't touch the controls for a minute is removed and can rejoin with one tap.
- **Winning:** First to 10 kills, or the most kills after 3 minutes. The match also ends early if everyone else leaves. The winner screen ranks every player, including those who left. If nobody is left, the TV goes back to the QR lobby. Your phone buzzes when you're hit.

## Arenas

The arena changes every match. Each has its own look and a twist. Don't like the next one? Press **Skip arena** on any phone (in the lobby or on the results screen), or → on the TV remote, to move to the following arena:

| Arena | Twist |
| --- | --- |
| Neon City | Classic layout with cover walls |
| Lava Core | Sliding platforms |
| Frost Station | Rising and falling lifts |
| Toxic Jungle | Drifting islands |
| Orbit Station | Low gravity |

![Arenas](docs/arenas.png)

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
2. Scan the QR code with up to 8 phones.
3. Move around to warm up, then press **Start match** on any phone (or Enter / OK on the TV).

The lobby shows each phone's round-trip lag in milliseconds. Green (under 60 ms) feels instant.

Options:

- `http://…:8080/?low` renders at 720p for slower TVs.
- `PORT=9000 npm start` uses another port.
- `MAX_PLAYERS=4 npm start` limits the room (default and maximum is 8).
- `http://…:8080/?arena=lava-core` starts on a specific arena (ids are in `map.js`).
- `http://…:8080/?idle=120` changes how long a player can stand still before being removed (seconds).
- `PUBLIC_HOST=my-pc.local npm start` puts a different address in the QR code if the detected one is wrong.
- On a laptop the controller page also works with the keyboard: WASD to move and fly, arrow keys to aim and fire, Q to swap, E for a grenade.

## How it works

```
 Phone (browser)            Local server (Node)               TV (browser)
 ┌──────────────┐  inputs  ┌───────────────────┐  inputs    ┌──────────────────┐
 │ twin sticks  │ ───────► │ serves the pages  │ ─────────► │ game simulation  │
 │ + buttons    │ ◄─────── │ relays WebSocket  │ ◄───────── │ + rendering      │
 └──────────────┘  status, │ messages, assigns │  status,   │ (source of truth)│
   up to 8         buzz    │ player slots      │  hits      └──────────────────┘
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
  map.js                     Arenas: layouts, themes, moving platforms, gravity
  render.js                  Neon renderer and effects
  sound.js                   Synthesized sound effects
```

The hub, the controller and the server don't know anything about jetpacks, so later games can plug into the same lobby and phone controller.

### Tuning

Weapon stats, jetpack strength, fuel and match length are constants at the top of `public/games/jetpack/game.js`. Arenas live in `public/games/jetpack/map.js`: each is a list of rectangles plus a color theme, background style, spawn points and pickup spots. Copy one to make a new arena; it joins the rotation automatically.

## Roadmap

- [x] Lag test: phones join by QR, live lag shown per player
- [x] Playable core: jetpack, 3 guns, grenades, pickups, respawn, scoring, rematch
- [x] Up to 8 players, power-ups, exit button, idle and disconnect handling
- [x] 5 themed arenas that rotate each match, moving platforms, low gravity
- [ ] Play-test with real phones and tune the feel
- [ ] Original character art
- [ ] Android TV app (WebView with the server built in, no laptop needed)
- [ ] Google Play release
- [ ] Samsung and LG TVs (needs a small cloud relay)

## License

All rights reserved for now.
