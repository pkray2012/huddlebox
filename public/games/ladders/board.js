// Snakes & Ladders rules: board layout and moves. No drawing here.

export const SIZE = 100;
export const LADDERS = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92 };
export const SNAKES = { 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };
export const MAX_SIXES = 3; // a third 6 in a row ends the turn

/**
 * Where a roll takes you. Overshooting 100 bounces back (97 + 5 -> 98).
 * Returns { path: squares hopped through, landed, end, jump: 'ladder'|'snake'|null }.
 */
export function move(from, roll) {
  const path = [];
  let at = from;
  let forward = true;
  for (let i = 0; i < roll; i++) {
    if (at === SIZE) forward = false;
    at += forward ? 1 : -1;
    path.push(at);
  }
  const landed = at;
  const end = LADDERS[landed] ?? SNAKES[landed] ?? landed;
  const jump = LADDERS[landed] ? 'ladder' : SNAKES[landed] ? 'snake' : null;
  return { path, landed, end, jump };
}
