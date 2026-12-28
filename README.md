# Huddlebox

Party games for the living-room TV. Up to 8 players share one screen and use their phones as controllers: scan the QR code on the TV, type a name and pick a game. Nothing to install on the phones, no gamepads, and no internet needed once it's installed.

It runs as an Android TV app, or on a computer connected to a TV. There are 12 games, and [adding one](docs/GAMES.md) means adding a folder.

![Games menu](docs/menu.jpg)

## Try it on a computer

You need [Node.js](https://nodejs.org) 18.18 or newer, with the computer and phones on the same Wi-Fi.

```bash
git clone https://github.com/tayyab-tamboli/huddlebox.git
cd huddlebox
npm install
npm start
```

1. Open the **TV screen** address it prints, on a laptop connected over HDMI or in the TV's own browser.
2. Scan the QR code with your phones.
3. The first player to join is the host and picks a game on their phone.

If phones can't connect, check that the computer's firewall allows port 8080, and that the Wi-Fi isn't a guest network that keeps devices apart.

| Setting | What it does |
| --- | --- |
| `PORT=9000 npm start` | Uses another port. `HTTPS_PORT` (8443) is the second one, for games that read phone motion. |
| `MAX_PLAYERS=4 npm start` | Limits the room. The default and maximum is 8. |
| `PUBLIC_HOST=my-pc.local npm start` | Puts a different address in the QR code if the detected one is wrong. |

## Install on an Android TV

1. Get the APK. Either [build it](#build-the-tv-app), or sign in to GitHub and open **Actions → Android TV app**, the latest green run on `main`, then **huddlebox-tv-apk** under Artifacts (unzip it).
2. Get it onto the TV:
   - **USB stick:** copy the APK to it, plug it into the TV and open it with a file manager app, or
   - **adb over Wi-Fi:** turn on Developer options and network debugging on the TV, then `adb connect <tv-ip>` and `adb install huddlebox-debug.apk`.
3. Allow "install unknown apps" when the TV asks.
4. Open **Huddlebox** from the TV's apps row and scan the QR code.

These are test builds, each signed with its own key. If an update won't install, uninstall the old version first.

On the remote, arrows choose a game, OK starts it, Back twice returns to the menu, and Back in the menu closes the app.

## Games

| Game | Players | Phone | How it plays |
| --- | --- | --- | --- |
| **Jetstorm** | 1-8 | Two thumb sticks | Jetpack battles across five arenas with guns, grenades and power-ups. First to 10 takeouts wins. [How to play](docs/JETSTORM.md). |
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
| **Teen Patti** | 2-8 | Private hand + bets | The three-card classic with virtual chips only. The host sets the boot, limits and timer. The next hand starts when a player taps Deal. |

| | |
| --- | --- |
| ![Bumper Brawl](docs/games/bumper.jpg) | ![Snakes & Ladders](docs/games/ladders.jpg) |
| ![Ludo](docs/games/ludo.jpg) | ![Chess](docs/games/chess.jpg) |
| ![Highway Rush](docs/games/highway.jpg) | ![Drag Duel](docs/games/drag.jpg) |
| ![Holo Range](docs/games/range.jpg) | ![Sketch Clash](docs/games/sketch.jpg) |
| ![Doodle Board](docs/games/doodle.jpg) | ![Teen Patti](docs/games/teenpatti.jpg) |
| ![Sixer Smash](docs/games/cricket.jpg) | ![Jetstorm](docs/games/jetpack.jpg) |

Most games have the same flow: a lobby card on the TV, **Start** on any phone (or OK on the remote), a results screen with **Play again**, and **‹ Games** for the host to go back to the menu. Doodle Board opens straight away, and in Teen Patti the host deals the first hand. Dice, moves, cards and guesses are decided on the TV, not on the phones. Players who join mid-game watch or wait for the next round; players who leave are handled without stalling the game (board games auto-play a turn after 20 seconds).

![Phone controllers](docs/phones.jpg)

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

- **The TV is the referee.** It rolls the dice, checks the moves and keeps the score, and phones send inputs. Two timing jobs run on the phone so Wi-Fi lag can't spoil them: driving your own car in Drag Duel, and the bowling needle in Sixer Smash.
- **The hub owns the room.** Joining, names, colors, host, reconnects and lag live in the hub pages, and players stay joined between games. Each game runs in its own iframe on the TV and on phones and talks through a small SDK (`public/sdk/`).
- **The server is tiny.** It serves the pages, makes the QR code, gives each phone a slot (and the same slot back if it reconnects) and forwards messages. In the TV app it's a small Kotlin server (`android/server`); `npm start` runs the same relay in Node (`server/hub.js`).
- **Smooth on cheap TVs.** three.js (WebGL) with quality that adapts to the TV, repeated models and particles drawn in single calls, no heavy full-screen effects, synthesized sounds, input messages sent straight away (no Nagle delay), and the TV keeps Wi-Fi in high-performance mode while the app is open.

### Project layout

```
public/tv/, public/controller/   The hub's pages: TV menu and phone menu
public/sdk/                      What games use to talk to players
public/games/<id>/               One folder per game; index.json is the menu order
public/games/kit/                Shared helpers: 3D stage, effects, sounds, lobby, results
server/                          Node server for development
android/server/                  Kotlin server used by the TV app
android/app/                     Android TV app: WebView and server
tools/scenery/                   Scripts that draw the games' backgrounds in Blender
test/                            Tests for rules, the server and game folders
docs/GAMES.md                    How to add a game
```

### Build the TV app

You need JDK 17 and the Android SDK.

```bash
cd android
./gradlew :app:assembleDebug    # app/build/outputs/apk/debug/app-debug.apk
./gradlew :server:run           # only the Kotlin server, on port 8080
```

If you publish your own version, change `applicationId` in `android/app/build.gradle.kts` and the name in `public/config.js` and `strings.xml`.

## Status

The games are playable and tested by automated checks, but have only been tried on a few real devices. Help is welcome with:

- Trying the games on more TVs and phones, especially cheap TVs, and reporting what you find
- Motion aiming in Holo Range on different phones
- Samsung and LG TVs, which need another way to run the server
- New games

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). You don't need the Android tools to work on games.

## Security

The server is made for a home network. Don't expose it to the internet. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). three.js and the fonts keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
