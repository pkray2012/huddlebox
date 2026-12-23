// Ludo rules and board geometry on a 15x15 grid. No drawing here.
//
// A token's progress: -1 in the yard, 0..50 on the shared track (counted from
// its own start square), 51..55 in its home column, 56 home.

export const HOME = 56;
export const TRACK = buildTrack();
/** Track squares where nobody can be captured: each start square and the star 8 ahead of it. */
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const MAX_SIXES = 3;

/** Seats around the board for 2, 3 or 4 players (2 players sit opposite). */
export const SEATS_FOR = { 1: [0], 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

/** The 52 shared squares as [col, row], starting at seat 0's start square. */
function buildTrack() {
  const t = [];
  const run = (c, r, dc, dr, n) => { for (let i = 0; i < n; i++) t.push([c + dc * i, r + dr * i]); };
  run(1, 6, 1, 0, 5);   run(6, 5, 0, -1, 6); run(7, 0, 1, 0, 2);
  run(8, 1, 0, 1, 5);   run(9, 6, 1, 0, 6);  run(14, 7, 0, 1, 2);
  run(13, 8, -1, 0, 5); run(8, 9, 0, 1, 6);  run(7, 14, -1, 0, 2);
  run(6, 13, 0, -1, 5); run(5, 8, -1, 0, 6); run(0, 7, 0, -1, 2);
  return t;
}

const HOME_COLUMNS = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];
export const HOME_COLUMN = HOME_COLUMNS;

/** Yard corner (top-left cell) of each seat's 6x6 base. */
export const YARD = [[0, 0], [9, 0], [9, 9], [0, 9]];

/** Shared-track index of a seat's token at progress p (0..50), else null. */
export function trackIndex(seat, p) { return p >= 0 && p <= 50 ? (13 * seat + p) % 52 : null; }

/** Grid cell [col, row] for a token, as a float so tokens can sit in the middle of things. */
export function cellOf(seat, p, i) {
  if (p < 0) {
    const [c, r] = YARD[seat];
    return [c + 2 + (i % 2) * 2, r + 2 + Math.floor(i / 2) * 2]; // around the middle of the base
  }
  if (p <= 50) { const [c, r] = TRACK[trackIndex(seat, p)]; return [c + 0.5, r + 0.5]; }
  if (p < HOME) { const [c, r] = HOME_COLUMNS[seat][p - 51]; return [c + 0.5, r + 0.5]; }
  // Home: a small triangle in the centre, pointing at the seat.
  const off = [[-0.55, 0], [0, -0.55], [0.55, 0], [0, 0.55]][seat];
  return [7.5 + off[0] + ((i % 2) - 0.5) * 0.3, 7.5 + off[1] + (Math.floor(i / 2) - 0.5) * 0.3];
}

/** Can a token at progress p move with this roll? */
export function canMove(p, roll) {
  if (p === HOME) return false;
  if (p < 0) return roll === 6;
  return p + roll <= HOME;
}

/** Progress after moving (assumes canMove). */
export const advance = (p, roll) => (p < 0 ? 0 : p + roll);

/**
 * Opponent tokens captured by landing at progress p:
 * players = [{ seat, tokens: [p, p, p, p] }]. Returns [{ player, i }].
 */
export function captures(players, seat, p) {
  const idx = trackIndex(seat, p);
  if (idx === null || SAFE.has(idx)) return [];
  const hit = [];
  for (const pl of players) {
    if (pl.seat === seat) continue;
    pl.tokens.forEach((q, i) => { if (trackIndex(pl.seat, q) === idx) hit.push({ player: pl, i }); });
  }
  return hit;
}
