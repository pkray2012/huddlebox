# Party Hub

A games app for the living-room TV. Up to 8 players share one screen and use their phones as controllers: scan the QR code on the TV, type a name, and pick a game. No app on the phones, no gamepads, no computer. The TV app runs everything.

Games plug in as folders (see [docs/GAMES.md](docs/GAMES.md)). The first game is **Jetstorm**, a neon jetpack shooter.

## Install on an Android TV

1. Download the APK: on GitHub open **Actions → Android TV app**, the latest green run, then **party-hub-tv-apk** under Artifacts (unzip it).
2. Get it onto the TV, either:
   - **USB stick:** copy the APK to a USB stick, plug it into the TV and open it with a file manager app (for example *File Commander* or *X-plore* from the Play Store), or
   - **adb over Wi-Fi:** turn on Developer options and Network/USB debugging on the TV, then `adb connect <tv-ip>` and `adb install party-hub-debug.apk`.
3. Allow "install unknown apps" for the file manager when the TV asks.
4. Open **Party Hub** from the TV's apps row. Phones on the same Wi-Fi scan the QR code.

Remote: arrows choose a game, OK starts it, Back twice returns to the games menu, Back in the menu closes the app.

## Jetstorm

![Gameplay](docs/gameplay.png)

### How to play

- **Join:** Scan the QR code on the TV with your phone (same Wi-Fi), enter a name, turn the phone sideways. Up to 8 players.
- **iPhone:** Safari can't hide its bars on a web page, so for full screen tap Share, then Add to Home Screen, and open Jetstorm from there.
- **Left thumb:** Run left and right. Push up to fire the jetpack. Fuel refills when you land. Hold down to drop through a platform.
- **Right thumb:** Aim. Push it far to shoot.
- **Grenade / Swap buttons:** Throw a grenade where you aim, or switch between your blaster and a picked-up gun.
- **Weapon pickups:** shotgun, railgun, extra grenades.
- **Power-ups:** health, shield (soaks 50 damage for up to 10 seconds), speed boost, double damage and endless jetpack fuel (8 seconds each). Nothing lasts forever: pickups vanish after 12 seconds if nobody grabs them (their ring empties and they blink near the end), and everyone always has the default blaster: a picked-up gun lasts 15 seconds or until its ammo runs out, then you're back to the blaster.
- **Leaving:** tap ✕ on the phone. Everyone on the TV sees who joined, left or dropped out. A player whose phone disconnects has 30 seconds to come back with their score. Anyone who doesn't touch the controls for a minute is removed and can rejoin with one tap.
- **Winning:** First to 10 kills, or the most kills after 3 minutes. The match also ends early if everyone else leaves. The winner screen ranks every player, including those who left. If nobody is left, the TV goes back to the QR lobby. Your phone buzzes when you're hit.

### Arenas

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

## Run it on a computer (development)

The TV app is the normal way to play. For working on games, the same hub runs from a computer. You need [Node.js](https://nodejs.org) 18 or newer, and the computer and phones on the same Wi-Fi.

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
3. The first player to join is the host and picks a game on their phone (or press Enter on the TV).

The lobby shows each phone's round-trip lag in milliseconds. Green (under 60 ms) feels instant.

Options:

- Jetstorm drops to 720p by itself if the TV can't hold a smooth frame rate. `…/games/jetpack/tv.html?low` forces 720p, `?hq` keeps 1080p.
- `PORT=9000 npm start` uses another port.
- `MAX_PLAYERS=4 npm start` limits the room (default and maximum is 8).
- `http://…:8080/?arena=lava-core` starts on a specific arena (ids are in `map.js`).
- `http://…:8080/?idle=120` changes how long a player can stand still before being removed (seconds).
- `PUBLIC_HOST=my-pc.local npm start` puts a different address in the QR code if the detected one is wrong.
- On a laptop the controller page also works with the keyboard: WASD to move and fly, arrow keys to aim and fire, Q to swap, E for a grenade.

## How it works

```
 Phone (browser)            Server (in the TV app)            TV (WebView)
 ┌──────────────┐  inputs  ┌───────────────────┐  inputs    ┌──────────────────┐
 │ hub page     │ ───────► │ serves the pages  │ ─────────► │ hub page: menu,  │
 │  └ game's    │ ◄─────── │ relays WebSocket  │ ◄───────── │ players, host    │
 │   controller │  status  │ messages, assigns │  status    │  └ game (iframe) │
 └──────────────┘          │ player slots, QR  │            └──────────────────┘
   up to 8                 └───────────────────┘
```

- **The TV is the referee.** All game logic runs in the TV page. Phones only send inputs, so nobody can cheat and phones stay simple.
- **The hub owns the room.** Joining, names, colors, host, reconnects and lag live in the hub pages, and players stay joined between games. Each game runs in its own iframe on the TV and on phones and talks through a small SDK (`public/sdk/`).
- **The server is tiny.** It serves the pages, makes the QR code, gives each phone a slot (and the same slot back if it reconnects) and forwards messages. In the TV app it's a dependency-free Kotlin server (`android/server`); `npm start` runs the same relay in Node (`server/index.js`).
- **Smooth on cheap TVs.** Canvas 2D with no engine, cached glow sprites, capped particles, synthesized sounds, input messages sent straight away (no Nagle delay), and the TV keeps Wi-Fi in high-performance mode while the app is open.

### Project layout

```
public/tv/                   TV hub: games menu, players, runs a game in an iframe
public/controller/           Phone hub: join, games menu, runs a game's controller
public/sdk/tv.js, phone.js   What games use to talk to players
public/games/index.json      Games in menu order
public/games/jetpack/        Jetstorm (game.json, tv.html, phone.html, game code)
server/index.js              Node server for development
android/server/              Kotlin server used by the TV app (also runs on a computer)
android/app/                 Android TV app: WebView + server, remote handling, banner
docs/GAMES.md                How to add a game
```

### Build the TV app yourself

GitHub Actions builds it on every push (`.github/workflows/android-tv.yml`). Locally, with the Android SDK installed: `cd android && ./gradlew :app:assembleDebug`. The Kotlin server alone runs with `./gradlew :server:run` (serves `public/` on port 8080).

### Tuning Jetstorm

Weapon stats, jetpack strength, fuel and match length are constants at the top of `public/games/jetpack/game.js`. Arenas live in `public/games/jetpack/map.js`: each is a list of rectangles plus a color theme, background style, spawn points and pickup spots. Copy one to make a new arena; it joins the rotation automatically.

## Roadmap

- [x] Lag test: phones join by QR, live lag shown per player
- [x] Playable core: jetpack, 3 guns, grenades, pickups, respawn, scoring, rematch
- [x] Up to 8 players, power-ups, exit button, idle and disconnect handling
- [x] 5 themed arenas that rotate each match, moving platforms, low gravity
- [ ] Play-test with real phones and tune the feel
- [ ] Original character art
- [x] Games hub: menu on TV and phones, host picks, games plug in as folders
- [x] Android TV app (WebView with the server built in, no laptop needed)
- [ ] More games
- [ ] Final app name and Play Store package id
- [ ] Google Play release
- [ ] Samsung and LG TVs (needs a small cloud relay)

## License

All rights reserved for now.
