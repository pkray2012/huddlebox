# Contributing

Thanks for helping. Bug reports, fixes, new games and results from real TVs are all welcome.

## Get it running

You need [Node.js](https://nodejs.org) 18.18 or newer. No Android tools are needed for the games.

```bash
npm install
npm start        # prints the TV address and the phone address
npm test         # rules, server and game folder checks
npm run lint
```

Open the TV address in a desktop browser, and join from a phone on the same Wi-Fi or from a second browser window at `/play`. There is no build step: edit a file and reload.

## Find your way around

- **A game:** one folder in `public/games/`. [docs/GAMES.md](docs/GAMES.md) covers the files, the SDK, graphics and smoothness.
- **The menu and joining:** `public/tv/` and `public/controller/`.
- **The server:** there are two, and they must behave the same. `server/hub.js` (Node) is for development and `android/server/` (Kotlin) runs inside the TV app. Change one, change the other.
- **The TV app:** `android/`. Run its server tests with `cd android && ./gradlew :server:test`.

## Before you open a pull request

- Open an issue first for a new game or a large change, so nobody builds something that won't be merged.
- Keep a pull request to one change, and say how you tested it.
- Run `npm test` and `npm run lint`. Add a test when you change rules or the server.
- For anything visual, add a screenshot. Say if you tried it on a real TV and phone, and which ones.

## Making a release

For maintainers: raise `versionCode` and `versionName` in `android/app/build.gradle.kts` and `version` in `package.json`, merge that, then push a tag such as `v1.1.0`. GitHub builds and tests the APK and puts it on the [releases page](https://github.com/tayyab-tamboli/huddlebox/releases).

## Rules for games

- **Keep rules apart from drawing.** Rules go in plain files that Node can test. `world.js` only draws.
- **The TV decides.** Phones send inputs. They never decide a dice roll, a move or a winner. The exception is split-second timing, which can be measured on the phone so lag doesn't spoil it (see Drag Duel).
- **It must run on a cheap TV.** See "Staying smooth" and "Every TV" in [docs/GAMES.md](docs/GAMES.md).
- **It must work offline.** No CDNs, analytics or outside requests.
- **Only add art, sounds, fonts and names you have the right to share.** Most art here is made in code. List anything third-party in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Don't copy another game's name, characters or look.

Contributions are shared under the project's [license](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md), and report security problems [privately](SECURITY.md).
