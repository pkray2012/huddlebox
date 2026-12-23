# Party Hub

A games app for the living-room TV. Up to 8 players share one screen and use their phones as controllers: scan the QR code on the TV, type a name, and pick a game. No app on the phones, no gamepads, no computer. The TV app runs everything.

Games plug in as folders (see [docs/GAMES.md](docs/GAMES.md)). There are 12 so far: **Jetstorm** (3D jetpack shooter) plus [eleven more](#more-games): Sixer Smash, Bumper Brawl, Snakes & Ladders, Ludo, Chess, Highway Rush, Drag Duel, Holo Range, Sketch Clash, Doodle Board and Teen Patti.

![Games menu](docs/menu.jpg)

## Install on an Android TV

1. Download the APK: on GitHub open **Actions → Android TV app**, the latest green run, then **party-hub-tv-apk** under Artifacts (unzip it).
2. Get it onto the TV, either:
   - **USB stick:** copy the APK to a USB stick, plug it into the TV and open it with a file manager app (for example *File Commander* or *X-plore* from the Play Store), or
   - **adb over Wi-Fi:** turn on Developer options and Network/USB debugging on the TV, then `adb connect <tv-ip>` and `adb install party-hub-debug.apk`.
3. Allow "install unknown apps" for the file manager when the TV asks.
4. Open **Party Hub** from the TV's apps row. Phones on the same Wi-Fi scan the QR code.

Remote: arrows choose a game, OK starts it, Back twice returns to the games menu, Back in the menu closes the app.

## Jetstorm

![Gameplay](docs/games/jetpack.jpg)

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

![Arenas](docs/arenas.jpg)

![Phone controllers](docs/phones.jpg)

## More games

Each game has its own 3D setting and matching phone controller. Classic board games keep their public-domain names; the others are original.

| Game | Players | Phone | How it plays |
| --- | --- | --- | --- |
| **Sixer Smash** | 2 at a time (solo plays the computer, others queue) | Aim, ball type + Release / swipe to bat | Cricket in two overs and three wickets each. The bowler picks a ball and its landing spot in secret, then stops a needle in the green; past the line is a no-ball and a free hit. The batter swipes toward a gap as the ball arrives, along the ground or lofted, and can risk one more run. Most runs wins; winner stays on. |
| **Bumper Brawl** | 2-8 | Thumb stick + Boost | Bumper pods on a shrinking sky arena. Ram everyone off; last pod standing takes the round, first to 3 rounds wins. Boosting pods hit 3x harder. |
| **Snakes & Ladders** | 1-6 | Dice (tap or shake) | The classic race to 100. A 6 rolls again, three 6s end your turn, overshooting 100 bounces back. |
| **Ludo** | 2-4 | Dice + token buttons | Classic rules: a 6 to leave the yard, captures send tokens home, ★ squares are safe, 6s, captures and getting home roll again, exact roll to finish. |
| **Chess** | 2 (others watch) | Your own board | Full rules (castling, en passant, promotion, mate, stalemate, draws). Tap a piece to see its legal moves. 10-minute clocks; winner stays on against the next challenger. |
| **Highway Rush** | 1-8 | ◀ / ▶ lane buttons + Nitro | Everyone drives one busy six-lane highway. Crashing into traffic knocks you back, and the police catch whoever falls too far behind. Grab ⚡ to refill nitro and ◆ for a one-hit shield. Traffic speeds up; last car driving wins. |
| **Drag Duel** | 1-8 (solo races a CPU rival) | GO / SHIFT + NOS | Quarter-mile drag races, everyone at once. Tap GO on green (too early costs 0.8 s), then SHIFT when the needle hits the green zone on your phone's rev counter. One NOS per race. Each phone runs its own car, so Wi-Fi lag never spoils a launch or a shift. |
| **Holo Range** | 1-8 | Point the phone + Fire | A 75-second shooting gallery over a city at dusk: holo discs, drones, jets and gold orbs, with combos up to x4. Shooting a red decoy costs points. Aim with the gyroscope like an air mouse, or drag on the pad. |
| **Sketch Clash** | 2-8 | Drawing pad / guess box | One player draws a secret word on their phone, it appears live on the TV, everyone else types guesses. Hints reveal letters as time runs out; faster guesses score more and the artist scores for each right guess. |
| **Doodle Board** | 1-8 | Drawing pad | A shared chalkboard. No score, just draw. |
| **Teen Patti** | 2-8 | Private hand + bets | The three-card classic with virtual chips only. The host sets the boot, limits and timer. |

| | |
| --- | --- |
| ![Bumper Brawl](docs/games/bumper.jpg) | ![Snakes & Ladders](docs/games/ladders.jpg) |
| ![Ludo](docs/games/ludo.jpg) | ![Chess](docs/games/chess.jpg) |
| ![Highway Rush](docs/games/highway.jpg) | ![Drag Duel](docs/games/drag.jpg) |
| ![Holo Range](docs/games/range.jpg) | ![Sketch Clash](docs/games/sketch.jpg) |
| ![Doodle Board](docs/games/doodle.jpg) | ![Teen Patti](docs/games/teenpatti.jpg) |
| ![Sixer Smash](docs/games/cricket.jpg) | |

Every game has the same flow: a lobby card on the TV, **Start** on any phone (or OK on the remote), a results screen with **Play again**, and **‹ Games** for the host to go back to the menu. Rules that matter for board games (dice, moves, guesses) are decided on the TV, so phones can't cheat. Players who join mid-game watch or wait for the next round; players who leave are handled without stalling the game (board games auto-play a turn after 20 seconds).

Rules tests (chess move generator, Ludo, Snakes & Ladders, Sketch Clash guesses, Highway Rush traffic, Drag Duel engine, bumper physics and Sixer Smash scoring): `npm test`.

Handy options (add to the game's TV URL when testing on a computer): Chess takes `?clock=300` for 5-minute clocks.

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

- Every 3D game lowers its own quality until the frame rate holds, and remembers the level on that TV.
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
- **Smooth on cheap TVs.** three.js (WebGL) with quality that adapts to the TV, repeated models and particles drawn in single calls, no heavy full-screen effects, synthesized sounds, input messages sent straight away (no Nagle delay), and the TV keeps Wi-Fi in high-performance mode while the app is open.

### Project layout

```
public/tv/                   TV hub: games menu, players, runs a game in an iframe
public/controller/           Phone hub: join, games menu, runs a game's controller
public/sdk/tv.js, phone.js   What games use to talk to players
public/games/index.json      Games in menu order
public/games/jetpack/        Jetstorm (game.json, tv.html, phone.html, game code)
public/games/kit/            Shared helpers for the other games (3D stage, effects, HUD, sounds, lobby/results, phone shell, dice)
public/games/<id>/           bumper, ladders, ludo, chess, highway, drag, range, sketch, doodle, teenpatti
public/vendor/, public/fonts/ three.js (MIT) and two open fonts (SIL OFL), served locally
server/index.js              Node server for development
android/server/              Kotlin server used by the TV app (also runs on a computer)
android/app/                 Android TV app: WebView + server, remote handling, banner
docs/GAMES.md                How to add a game
test/                        Rules tests for the games (npm test)
```

### Build the TV app yourself

GitHub Actions builds it on every push (`.github/workflows/android-tv.yml`). Locally, with the Android SDK installed: `cd android && ./gradlew :app:assembleDebug`. The Kotlin server alone runs with `./gradlew :server:run` (serves `public/` on port 8080).

### Tuning Jetstorm

Weapon stats, jetpack strength, fuel and match length are constants at the top of `public/games/jetpack/game.js`. Arenas live in `public/games/jetpack/map.js`: each is a list of rectangles plus spawn points and pickup spots. Its 3D look is built in `arenas.js`.

## Roadmap

- [x] Lag test: phones join by QR, live lag shown per player
- [x] Playable core: jetpack, 3 guns, grenades, pickups, respawn, scoring, rematch
- [x] Up to 8 players, power-ups, exit button, idle and disconnect handling
- [x] 5 themed arenas that rotate each match, moving platforms, low gravity
- [ ] Play-test with real phones and tune the feel
- [x] Original 3D look for every game, the menu and the phones
- [x] Games hub: menu on TV and phones, host picks, games plug in as folders
- [x] Android TV app (WebView with the server built in, no laptop needed)
- [x] More games: Bumper Brawl, Snakes & Ladders, Ludo, Chess, Highway Rush, Drag Duel, Holo Range, Sketch Clash
- [ ] Play-test the new games on real phones (tilt and gyro aim directions especially)
- [ ] Final app name and Play Store package id
- [ ] Google Play release
- [ ] Samsung and LG TVs (needs a small cloud relay)

## License

All rights reserved for now.
