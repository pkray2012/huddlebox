# Jetstorm

![Gameplay](games/jetpack.jpg)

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

![Arenas](arenas.jpg)

![Phone controllers](phones.jpg)

## Tuning

Weapon stats, jetpack strength, fuel and match length are constants at the top of `public/games/jetpack/game.js`. Arenas live in `public/games/jetpack/map.js`: each is a list of rectangles plus spawn points and pickup spots. Its 3D look is built in `arenas.js`.

## Testing on a computer

The controller page works with a keyboard: WASD to move and fly, arrow keys to aim and fire, Q to swap, E for a grenade. Add these to the TV screen's address, for example `http://192.168.1.20:8080/?arena=lava-core`:

- `?arena=lava-core` starts on a specific arena (ids are in `map.js`).
- `?idle=120` changes how long a player can stand still before being removed (seconds).
