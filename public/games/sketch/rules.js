// Sketch Clash rules: guess checking, hints and scoring. No drawing here.

export const DRAW_SECONDS = 80;
export const PICK_SECONDS = 12;
export const REVEAL_SECONDS = 4;

/** Lowercase letters only, so "Ice-Cream!" matches "ice cream". */
export const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');

/** Edit distance, for "so close!" hints. */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** 'right' | 'close' | 'wrong'. Plurals count ("cats" for "cat"). */
export function check(guess, word) {
  const g = norm(guess), w = norm(word);
  if (!g) return 'wrong';
  if (g === w || g === `${w}s` || `${g}s` === w || g === `${w}es`) return 'right';
  if (w.length >= 4 && distance(g, w) <= (w.length >= 8 ? 2 : 1)) return 'close';
  return 'wrong';
}

/**
 * The word as blanks, with some letters shown: none at first, then more as time runs out.
 * `shown` is a list of letter positions to reveal.
 */
export function pattern(word, shown = []) {
  return [...word].map((ch, i) => (ch === ' ' ? '  ' : shown.includes(i) ? ch.toUpperCase() : '_')).join(' ');
}

/** Letter positions to reveal at this point in the turn (k = 0..1 of time used). */
export function revealFor(word, k, order) {
  const letters = order.filter((i) => word[i] !== ' ');
  const count = k > 0.75 ? Math.ceil(letters.length / 3) : k > 0.5 ? 1 : 0;
  return letters.slice(0, Math.min(count, letters.length - 1));
}

/** Points for a right guess: faster is better, first guesser gets a bonus. */
export function guessPoints(timeLeft, order) {
  return Math.round(100 + 200 * (timeLeft / DRAW_SECONDS)) + (order === 0 ? 50 : 0);
}
export const DRAWER_POINTS = 60; // per player who guessed it

/** n random distinct words, avoiding ones used already this game. */
export function pickWords(all, used, n = 3, rand = Math.random) {
  const pool = all.filter((w) => !used.has(w));
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

/** Ink colors on the white paper. The TV and the phone both use this list. */
export const INKS = ['#1d1a2b', '#e8283c', '#ff7a1a', '#f5b800', '#1fa84a', '#1487e0', '#7a3ff0', '#f03ca0', '#8a5230'];
export const ERASER = 'eraser';
