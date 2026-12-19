// Rules tests for the hub games. Run with `npm test` (Node 18+, no dependencies).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fromFen, legalMoves, apply, status, san, sqIndex } from '../public/games/chess/engine.js';
import { move as laddersMove } from '../public/games/ladders/board.js';
import { TRACK, canMove, advance, captures, cellOf, HOME } from '../public/games/ludo/rules.js';
import { check, pattern } from '../public/games/sketch/rules.js';
import { RallySim, RULES } from '../public/games/rally/sim.js';
import { TRACKS } from '../public/games/rally/tracks.js';
import { BumperSim } from '../public/games/bumper/sim.js';

const perft = (s, d) => (d === 0 ? 1 : legalMoves(s).reduce((n, m) => n + perft(apply(s, m), d - 1), 0));

test('chess move generator matches known perft counts', () => {
  assert.equal(perft(fromFen(), 3), 8902);
  // "Kiwipete": castling, en passant, promotions and pins all in one position.
  assert.equal(perft(fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 2), 2039);
  assert.equal(perft(fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 3), 2812);
});

test('chess notation and checkmate', () => {
  let s = fromFen();
  const notes = [];
  for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) {
    const moves = legalMoves(s);
    const m = moves.find((x) => x.from === sqIndex(uci.slice(0, 2)) && x.to === sqIndex(uci.slice(2)));
    notes.push(san(s, m, moves));
    s = apply(s, m);
  }
  assert.deepEqual(notes, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(status(s), 'checkmate');
  assert.equal(status(fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), 'stalemate');
});

test('snakes and ladders: ladders, snakes and bouncing off 100', () => {
  assert.equal(laddersMove(0, 4).end, 25);          // ladder 4 -> 25
  assert.equal(laddersMove(20, 7).end, 5);          // snake 27 -> 5
  assert.deepEqual(laddersMove(97, 5).path, [98, 99, 100, 99, 98]);
  assert.equal(laddersMove(95, 5).end, 100);
});

test('ludo: track shape, leaving the yard, exact finish, captures and safe squares', () => {
  assert.equal(TRACK.length, 52);
  assert.equal(new Set(TRACK.map(String)).size, 52);
  assert.equal(canMove(-1, 5), false);
  assert.equal(canMove(-1, 6), true);
  assert.equal(advance(-1, 6), 0);
  assert.equal(canMove(54, 3), false);              // would overshoot home
  assert.equal(canMove(54, 2), true);
  assert.deepEqual(cellOf(0, 51, 0), [1.5, 7.5]);   // first home-lane square for seat 0
  const players = [{ seat: 0, tokens: [5, -1, -1, -1] }, { seat: 2, tokens: [-1, -1, -1, -1] }];
  // Seat 2's progress 31 is the shared square 5 of seat 0 ((26 + 31) % 52 = 5).
  assert.equal(captures(players, 2, 31).length, 1);
  players[0].tokens[0] = 8;                         // a star square
  assert.equal(captures(players, 2, 34).length, 0);
  assert.equal(HOME, 56);
});

test('sketch clash: guesses and hints', () => {
  assert.equal(check('Ice-Cream!', 'ice cream'), 'right');
  assert.equal(check('cats', 'cat'), 'right');
  assert.equal(check('elefant', 'elephant'), 'close');
  assert.equal(check('dog', 'cat'), 'wrong');
  assert.equal(pattern('hot dog', [0]), 'H _ _    _ _ _');
});

test('tilt rally: a simple bot finishes every track', () => {
  for (const track of TRACKS) {
    const sim = new RallySim(track);
    sim.addCar(0, 'bot', '#fff');
    sim.resetRace();
    sim.racing = true;
    const n = sim.pts.length;
    for (let t = 0; t < 120 * 120 && !sim.cars.get(0).done; t++) {
      const c = sim.cars.get(0), look = sim.pts[(c.idx + 25) % n];
      let turn = Math.atan2(look.y - c.y, look.x - c.x) - c.a;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      sim.setInput(0, { s: turn * 2.5, br: Math.abs(turn) > 0.9 ? 1 : 0, bo: 1 });
      sim.update(1 / 120);
    }
    assert.ok(sim.cars.get(0).done, `${track.name}: finished ${RULES.laps} laps`);
  }
});

test('bumper brawl: a pod pushed off the disc is knocked out', () => {
  const events = [];
  const sim = new BumperSim((e) => events.push(e));
  sim.addPod(0, 'a', '#fff');
  sim.addPod(1, 'b', '#fff');
  sim.resetRound();
  sim.live = true;
  for (let t = 0; t < 120 * 4; t++) { sim.setInput(0, { mx: 1, my: 0 }); sim.update(1 / 120); }
  assert.ok(events.some((e) => e.type === 'out' && e.slot === 0));
});

test('doodle board snapshot splits into small parts and joins back exactly', async () => {
  const { snapshotParts, addPiece, cleanStroke } = await import('../public/games/doodle/board.js');
  const strokes = [];
  for (let k = 0; k < 40; k++) {
    const p = [];
    for (let i = 0; i < 3000; i++) p.push((i * 7 + k) % 1600, (i * 3 + k) % 900);
    strokes.push({ id: `${k % 4}.s${k}`, s: k % 4, c: '#39f0ff', w: 12, p });
  }
  strokes.push({ id: '1.dot', s: 1, c: '#ffffff', w: 5, p: [10, 10] });
  const parts = snapshotParts(strokes);
  assert.ok(parts.length > 1);
  for (const part of parts) assert.ok(JSON.stringify({ t: 'board', part: 0, of: 99, strokes: part }).length < 64 * 1024);
  const back = [];
  for (const part of parts) for (const piece of part) addPiece(back, piece, { overlap: true });
  assert.deepEqual(back.map((s) => s.id), strokes.map((s) => s.id));
  back.forEach((s, i) => assert.deepEqual(s.p, strokes[i].p));
  assert.deepEqual(snapshotParts([]), [[]]);

  const s = cleanStroke({ id: 'x', c: 'javascript:', w: 999, p: [-5, 2000, 3, 4, 5] });
  assert.deepEqual(s, { id: 'x', c: '#ffffff', w: 80, p: [0, 900, 3, 4] });
  assert.equal(cleanStroke({ id: 1, p: [] }), null);
});
